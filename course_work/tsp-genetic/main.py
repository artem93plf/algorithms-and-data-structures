from pathlib import Path
from typing import Annotated

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

from algorithm import Settings, solve

STATIC = Path(__file__).resolve().parent / 'static'
Coordinate = Annotated[float, Field(ge=-1_000_000, le=1_000_000, allow_inf_nan=False)]


class RunRequest(BaseModel):
    # Минимум четыре города позволяет показать нетривиальный пример скрещивания.
    points: list[tuple[Coordinate, Coordinate]] = Field(min_length=4, max_length=50)
    population_size: int = Field(default=36, ge=4, le=100)
    mutation_rate: float = Field(default=0.2, ge=0, le=1, allow_inf_nan=False)
    generations: int = Field(default=50, ge=1, le=120)
    seed: int = Field(default=26, ge=0, le=2_147_483_647)

    @model_validator(mode='after')
    def require_unique_points(self):
        if len(set(self.points)) != len(self.points):
            raise ValueError('Координаты городов должны быть уникальными.')
        xs, ys = zip(*self.points)
        if max(max(xs) - min(xs), max(ys) - min(ys)) < 1e-300:
            raise ValueError('Увеличьте масштаб координат для расчёта приспособленности.')
        return self


app = FastAPI(title='Коммивояжёр · Генетический алгоритм')
app.mount('/static', StaticFiles(directory=STATIC), name='static')


@app.get('/', include_in_schema=False)
def index():
    return FileResponse(STATIC / 'index.html')


@app.get('/favicon.ico', include_in_schema=False)
def favicon():
    return FileResponse(STATIC / 'favicon.svg', media_type='image/svg+xml')


@app.post('/api/solve')
def run_algorithm(request: RunRequest):
    settings = Settings(
        population_size=request.population_size,
        mutation_rate=request.mutation_rate,
        generations=request.generations,
        seed=request.seed,
    )
    return solve(request.points, settings)
