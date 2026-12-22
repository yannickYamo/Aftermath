"""Independent request audit fixtures. No simulation or NumPy needed."""
from copy import deepcopy
from unittest import TestCase, skipUnless

from backend.verify_request import ROOT, changes, effective_inputs, f32, read, score, summary, trigger


class RequestRules(TestCase):
    def test_first_zero_and_final_zero_answer_different_questions(self):
        rows = [{"obs": [0.] * 48 + [.2]} for _ in range(301)]
        rows[300]["obs"][48] = rows[299]["obs"][48] = 0
        self.assertIsNone(trigger(rows, "prospective", 298))
        rows[298]["obs"][48] = 0
        self.assertEqual(trigger(rows, "prospective", 298), 298)
        rows[9]["obs"][48] = 0
        self.assertEqual(trigger(rows, "prospective", 298), 9)
        self.assertEqual(trigger(rows, "discovery", 298), 298)
        rows[299]["obs"][48] = .2
        self.assertIsNone(trigger(rows, "discovery", 298))

    def test_fall_dwell_and_finish_boundaries(self):
        rows = [dict(tick=i, tilt=0, qpos=[0., 0.]) for i in range(301)]
        rows[-1]["qpos"] = [.45, -.2]
        self.assertFalse(score(rows)["success"])
        rows[-1]["qpos"][1] = -.199
        for row in rows[-4:]:
            row["tilt"] = 1.2
        self.assertTrue(score(rows)["success"])
        rows[-5]["tilt"] = 1.2
        self.assertEqual(score(rows)["fallAt"], 296)
        self.assertFalse(score(rows)["success"])
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            score(rows[:-1])

    def test_tied_marginals_keep_both_transition_directions(self):
        fall = dict(fallAt=280, success=False)
        win = dict(fallAt=None, success=True)
        pairs = [dict(fork=220, original=win, alternative=fall),
                 dict(fork=230, original=fall, alternative=win),
                 dict(fork=None, original=win, alternative=win)]
        result = summary(pairs, dict(bootstrapSeed=451206, draws=1000))
        self.assertEqual((result["n"], result["triggered"]), (3, 2))
        for event in ("falls", "completion"):
            transition = result[event]
            self.assertEqual((transition["added"], transition["removed"]), (1, 1))
            self.assertEqual(transition["deltaPp"], 0)
            self.assertEqual(transition["timingIntervalPp"], [-100, 100])


CASE = ".artifacts/requests/discovery-158.json"


@skipUnless((ROOT / CASE).exists(), "Requires generated private request triplets")
class RecordedRequest(TestCase):
    @classmethod
    def setUpClass(cls):
        case = read(CASE)
        cls.original = case["original"]
        cls.alternative = case["alternative"]
        cls.identity = cls.original["record"]["identity"]

    def test_reconstruction_preserves_proposal_and_replaces_only_speed(self):
        vectors = effective_inputs(self.alternative, self.identity, 249)
        self.assertEqual(len(vectors), 300)
        obs = self.alternative["record"]["rows"][249]["obs"]
        self.assertEqual(obs[48], 0)
        self.assertEqual(vectors[249], obs[:48] + [f32(.2)] + obs[49:])
        self.assertEqual(changes(self.original, self.alternative, 249),
                         dict(action=249, target=250, first=251))

    def test_rejects_missing_override_and_bad_sensor_queue(self):
        branch = deepcopy(self.alternative)
        branch["issued"][250] = 0
        with self.assertRaisesRegex(ValueError, "issued request"):
            effective_inputs(branch, self.identity, 249)
        branch["issued"][250] = f32(.2)
        branch["record"]["rows"][250]["obs"][0] += .1
        with self.assertRaisesRegex(ValueError, "Observation"):
            effective_inputs(branch, self.identity, 249)

    def test_rejects_prefix_or_fork_drift(self):
        with self.assertRaisesRegex(ValueError, "no-trigger"):
            changes(self.original, self.alternative, None)
        for tick in (248, 249, 250):
            with self.subTest(tick=tick):
                branch = deepcopy(self.alternative)
                branch["record"]["rows"][tick]["warm"][0] += .01
                with self.assertRaises(ValueError):
                    changes(self.original, branch, 249)
