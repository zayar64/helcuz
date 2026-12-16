from django.core.exceptions import ValidationError
from django.test import SimpleTestCase

from api.services.brackets import (
  lb_plan,
  next_pow2,
  round_robin_pairs,
  seed_order,
  validate_double_elim,
)


class SeedingTests(SimpleTestCase):
  def test_next_pow2(self):
    self.assertEqual([next_pow2(n) for n in (2, 3, 5, 8, 9)], [2, 4, 8, 8, 16])

  def test_known_orders(self):
    self.assertEqual(seed_order(2), [1, 2])
    self.assertEqual(seed_order(4), [1, 4, 2, 3])
    self.assertEqual(seed_order(8), [1, 8, 4, 5, 2, 7, 3, 6])

  def test_top_two_seeds_are_in_opposite_halves(self):
    order = seed_order(16)
    self.assertLess(order.index(1), 8)
    self.assertGreaterEqual(order.index(2), 8)


class RoundRobinTests(SimpleTestCase):
  def test_every_pair_meets_exactly_once(self):
    for n in (2, 3, 4, 5, 6, 8):
      pairs = [frozenset(p) for rnd in round_robin_pairs(range(n)) for p in rnd]
      self.assertEqual(len(pairs), n * (n - 1) // 2, n)
      self.assertEqual(len(set(pairs)), len(pairs), n)

  def test_nobody_plays_twice_in_a_round(self):
    for rnd in round_robin_pairs(range(6)):
      teams = [t for p in rnd for t in p]
      self.assertEqual(len(teams), len(set(teams)))


class DoubleElimPlanTests(SimpleTestCase):
  def total_matches(self, upper, lower):
    return (upper - 1) + sum(n for _, n, _ in lb_plan(upper, lower)) + 1

  def test_match_counts(self):
    expected = {(4, 0): 6, (8, 0): 14, (16, 0): 30, (4, 2): 8, (4, 4): 10, (8, 4): 18}
    for (u, l), total in expected.items():
      self.assertEqual(self.total_matches(u, l), total, (u, l))

  def test_invalid_sizes_rejected(self):
    for u, l in [(6, 0), (2, 0), (4, 3), (8, 2)]:
      with self.assertRaises(ValidationError, msg=(u, l)):
        validate_double_elim(u, l)
