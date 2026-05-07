import os
import tempfile
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pypmml import Model
from pydantic import BaseModel, Field

MODEL_PATH = os.getenv("PMML_MODEL_PATH", "./industry_model.pmml")

_model: Model | None = None


def get_model() -> Model:
    if _model is None:
        raise HTTPException(status_code=503, detail="No model loaded")
    return _model


def load_model_from_path(path: str) -> Model:
    if not os.path.exists(path):
        raise FileNotFoundError(f"Model file not found: {path}")
    return Model.load(path)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _model
    try:
        _model = load_model_from_path(MODEL_PATH)
        print(f"Loaded model from {MODEL_PATH}")
    except FileNotFoundError as e:
        print(f"Warning: {e}. POST /model/upload to load a model.")
    yield


app = FastAPI(title="PMML Model API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictRequest(BaseModel):
    ProductionVolume: float = Field(..., description="Volume of production units")
    SupplierQuality: float = Field(..., description="Supplier quality score")
    DeliveryDelay: float = Field(..., description="Delivery delay in days")
    MaintenanceHours: float = Field(..., description="Hours spent on maintenance")
    InventoryTurnover: float = Field(..., description="Inventory turnover rate")
    StockoutRate: float = Field(..., description="Rate of stockouts")
    WorkerProductivity: float = Field(..., description="Worker productivity index")
    EnergyConsumption: float = Field(..., description="Energy consumed in kWh")


class PredictResponse(BaseModel):
    predicted_production_cost: float


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": _model is not None}


@app.get("/model/info")
def model_info():
    model = get_model()
    input_fields = [
        {"name": f.name, "dataType": f.dataType, "optype": f.optype}
        for f in model.inputFields
    ]
    output_fields = [
        {"name": f.name, "dataType": f.dataType, "optype": f.optype}
        for f in model.outputFields
    ]
    return {
        "model_name": getattr(model, "modelName", None),
        "model_version": getattr(model, "version", None),
        "input_fields": input_fields,
        "output_fields": output_fields,
    }


@app.post("/predict", response_model=PredictResponse)
def predict(request: PredictRequest):
    model = get_model()
    try:
        result = model.predict(request.model_dump())
        return PredictResponse(predicted_production_cost=result["prediction(ProductionCost)"])
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e))


@app.post("/predict/batch")
def predict_batch(records: list[PredictRequest]):
    model = get_model()
    try:
        results = [
            {"predicted_production_cost": model.predict(r.model_dump())["prediction(ProductionCost)"]}
            for r in records
        ]
        return {"predictions": results, "count": len(results)}
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e))


@app.post("/model/upload")
async def upload_model(file: UploadFile = File(...)):
    global _model
    if not file.filename or not file.filename.endswith(".pmml"):
        raise HTTPException(status_code=400, detail="File must have a .pmml extension")

    contents = await file.read()
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pmml") as tmp:
            tmp.write(contents)
            tmp_path = tmp.name

        new_model = Model.load(tmp_path)
        _model = new_model
        return {"message": f"Model '{file.filename}' loaded successfully"}
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to load PMML model: {e}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
