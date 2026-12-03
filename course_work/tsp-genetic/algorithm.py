"""Генетический алгоритм для евклидовой задачи коммивояжёра."""

from dataclasses import dataclass
from math import hypot
from random import Random
from time import perf_counter

Point = tuple[float, float]
Route = tuple[int, ...]
DistanceMatrix = list[list[float]]


@dataclass(frozen=True)
class Settings:
    population_size: int = 36
    mutation_rate: float = 0.2
    generations: int = 50
    seed: int = 26


def distance_matrix(points: list[Point]) -> DistanceMatrix:
    return [
        [hypot(x - other_x, y - other_y) for other_x, other_y in points]
        for x, y in points
    ]


def route_length(route: Route, distances: DistanceMatrix) -> float:
    return sum(distances[route[i - 1]][city] for i, city in enumerate(route))


def ordered_crossover(first: Route, second: Route, start: int, end: int) -> Route:
    """Сохраняет участок первого родителя и порядок остальных городов второго."""
    segment = first[start:end]
    occupied = set(segment)
    rotated = second[end:] + second[:end]
    remaining = tuple(city for city in rotated if city not in occupied)
    tail_size = len(first) - end
    return remaining[tail_size:] + segment + remaining[:tail_size]


def inversion(route: Route, start: int, end: int) -> Route:
    return route[:start] + route[start:end][::-1] + route[end:]


def solve(points: list[Point], settings: Settings, *, record_history: bool = True) -> dict:
    start_time = perf_counter()
    rng = Random(settings.seed)
    distances = distance_matrix(points)
    cities = range(len(points))
    population = [tuple(rng.sample(cities, len(cities))) for _ in range(settings.population_size)]
    history = []
    example = None

    for generation in range(settings.generations + 1):
        scored = sorted(
            ((route_length(route, distances), route) for route in population),
            key=lambda item: item[0],
        )
        best_length, best_route = scored[0]
        if record_history:
            history.append({
                'generation': generation,
                'best_length': best_length,
                'best_fitness': 1 / best_length,
                'mean_fitness': sum(1 / length for length, _ in scored) / len(scored),
                'population': [{'route': route, 'length': length} for length, route in scored],
                'example': example,
            })
        if generation == settings.generations:
            break

        elite = best_route
        population = [elite]
        for child_index in range(1, settings.population_size):
            first = min(rng.sample(scored, 3), key=lambda item: item[0])[1]
            second = min(rng.sample(scored, 3), key=lambda item: item[0])[1]
            left, right = sorted(rng.sample(cities, 2))
            child = ordered_crossover(first, second, left, right + 1)
            mutation = None
            offspring = child
            if rng.random() < settings.mutation_rate:
                begin, finish = sorted(rng.sample(cities, 2))
                mutation = (begin, finish + 1)
                offspring = inversion(child, *mutation)
            population.append(offspring)
            if record_history and child_index == 1:
                example = {
                    'parents': (first, second),
                    'crossover': (left, right + 1),
                    'child': child,
                    'mutation': mutation,
                    'offspring': offspring,
                    'elite': elite,
                }
    return {
        'best_route': best_route,
        'best_length': best_length,
        'elapsed_ms': (perf_counter() - start_time) * 1000,
        'history': history,
    }
