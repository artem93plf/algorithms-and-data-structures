import unittest

from algorithm import Settings, distance_matrix, inversion, ordered_crossover, route_length, solve


class GeneticAlgorithmTests(unittest.TestCase):
    def setUp(self):
        self.square = [(0, 0), (1, 0), (1, 1), (0, 1)]
        self.points = self.square + [(2, 1), (-1, 2), (3, 5), (1, 4)]
        self.settings = Settings(population_size=10, mutation_rate=0.5, generations=8, seed=26)

    def test_distance_matrix_uses_euclidean_distance(self):
        self.assertEqual(distance_matrix([(0, 0), (3, 4)]), [[0.0, 5.0], [5.0, 0.0]])

    def test_route_length_includes_return_to_start(self):
        self.assertAlmostEqual(route_length((0, 1, 2, 3), distance_matrix(self.square)), 4.0)

    def test_crossover_preserves_segment_and_other_parent_order(self):
        first = (0, 1, 2, 3, 4, 5)
        second = (5, 2, 0, 4, 1, 3)
        self.assertEqual(ordered_crossover(first, second, 1, 4), (4, 1, 2, 3, 5, 0))

    def test_mutation_reverses_only_selected_segment(self):
        self.assertEqual(inversion((0, 1, 2, 3, 4), 1, 4), (0, 3, 2, 1, 4))

    def test_every_generation_contains_valid_routes(self):
        result = solve(self.points, self.settings)
        self.assertEqual(len(result['history']), self.settings.generations + 1)
        for frame in result['history']:
            self.assertEqual(len(frame['population']), self.settings.population_size)
            for item in frame['population']:
                self.assertEqual(sorted(item['route']), list(range(len(self.points))))
            self.assertAlmostEqual(frame['best_fitness'], 1 / frame['best_length'])

    def test_elitism_keeps_best_length_from_increasing(self):
        best_lengths = [frame['best_length'] for frame in solve(self.points, self.settings)['history']]
        self.assertEqual(best_lengths, sorted(best_lengths, reverse=True))

    def test_seed_reproduces_recorded_history(self):
        first = solve(self.points, self.settings)
        second = solve(self.points, self.settings)
        self.assertEqual(first['history'], second['history'])

    def test_square_with_known_optimum(self):
        result = solve(self.square, self.settings)
        self.assertAlmostEqual(result['best_length'], 4.0)

    def test_mutation_probability_extremes(self):
        for rate in (0, 1):
            with self.subTest(rate=rate):
                settings = Settings(population_size=6, mutation_rate=rate, generations=4, seed=26)
                for frame in solve(self.points, settings)['history'][1:]:
                    example = frame['example']
                    self.assertEqual(example['mutation'] is not None, bool(rate))

    def test_turning_off_history_keeps_same_answer(self):
        visual = solve(self.points, self.settings)
        benchmark = solve(self.points, self.settings, record_history=False)
        self.assertEqual(visual['best_route'], benchmark['best_route'])
        self.assertEqual(visual['best_length'], benchmark['best_length'])
        self.assertEqual(benchmark['history'], [])


if __name__ == '__main__':
    unittest.main()
