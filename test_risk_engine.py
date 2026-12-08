import unittest
from pathlib import Path
from risk_engine_simulation import verify, InvalidRecord, run_cases

class RiskEngineTests(unittest.TestCase):
    def setUp(self):
        self.intent={"recipient":"DEMO_A","asset":"DEMO_TOKEN","cap":"50"}
        self.effect={"recipient":"DEMO_A","asset":"DEMO_TOKEN","amount":"50"}
    def test_demo_scenarios(self):
        for row in run_cases(Path(__file__).with_name("demo_cases.json")):
            with self.subTest(row=row["id"]):
                self.assertEqual(row["verdict"],row["expected"])
    def test_cap_requires_step_up_even_with_zero_risk(self):
        self.assertEqual(verify(self.intent,self.effect|{"amount":"50.01"}).verdict,"STEP-UP")
    def test_recipient_override(self):
        self.assertEqual(verify(self.intent,self.effect|{"recipient":"DEMO_B"}).verdict,"BLOCK")
    def test_asset_override(self):
        self.assertEqual(verify(self.intent,self.effect|{"asset":"OTHER_TOKEN"}).verdict,"BLOCK")
    def test_exact_cap(self):
        self.assertEqual(verify(self.intent,self.effect).verdict,"ALLOW")
    def test_invalid_amount(self):
        for val in ("NaN","Infinity","0","-1","abc"):
            with self.subTest(amount=val), self.assertRaises(InvalidRecord):
                verify(self.intent,self.effect|{"amount":val})
    def test_invalid_risk(self):
        for val in (True, 1.2, float("nan"), -0.1):
            with self.subTest(risk=val), self.assertRaises(InvalidRecord):
                verify(self.intent,self.effect,val)
    def test_fingerprint_changes_with_effect(self):
        self.assertNotEqual(verify(self.intent,self.effect).fingerprint,
                            verify(self.intent,self.effect|{"amount":"49"}).fingerprint)
    def test_fingerprint_is_stable_for_equal_numeric_amount(self):
        self.assertEqual(verify(self.intent,self.effect).fingerprint,
                         verify(self.intent,self.effect|{"amount":"50.0"}).fingerprint)
if __name__=="__main__":
    unittest.main()
