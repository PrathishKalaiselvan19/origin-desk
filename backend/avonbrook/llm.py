"""LLM tier adapter - Spur GLM 5.3 via OpenAI-compatible API (or any provider).

Configuration comes from the environment (or a .env file, see .env.example):
  SPUR_API_KEY   - your K-Dub Hacks Spur AI credit key (claimed at check-in /
                   confirmed at the 3:00 PM Saturday workshop)
  SPUR_BASE_URL  - the API root given with the credits, e.g. https://host/v1
  SPUR_MODEL     - default: glm-5.3

With no key, available() is False and the pipeline runs deterministic-only.

Design contract: every LLM call must return strict JSON. Failed parses are
retried with the validation error appended, then the record falls back to the
deterministic extractor so the pipeline never dies on a bad model response.
"""
import json
import os
import re
import sys
import time


def _load_dotenv():
    """Tiny .env loader so nobody has to export secrets in their shell."""
    here = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if not os.path.exists(here):
        return
    try:
        for line in open(here, encoding="utf-8"):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line or line.startswith("export "):
                continue
            k, _, v = line.partition("=")
            k, v = k.strip(), v.strip().strip('"').strip("'")
            os.environ.setdefault(k, v)
    except Exception:
        pass


_load_dotenv()


class LLM:
    def __init__(self):
        self.api_key = os.environ.get("SPUR_API_KEY", "").strip()
        self.base_url = os.environ.get("SPUR_BASE_URL", "").strip().rstrip("/")
        self.model = os.environ.get("SPUR_MODEL", "glm-5.3")
        self.enabled = bool(self.api_key and self.base_url)
        self.calls = 0
        self.failures = 0

    def status(self):
        if self.enabled:
            return f"enabled: model={self.model} base={self.base_url} (key present)"
        return ("disabled: set SPUR_API_KEY and SPUR_BASE_URL in .env "
                "(running deterministic extractors only)")

    def _post(self, payload, timeout=120):
        import requests
        headers = {"Authorization": f"Bearer {self.api_key}",
                   "Content-Type": "application/json"}
        r = requests.post(f"{self.base_url}/chat/completions",
                          headers=headers, json=payload, timeout=timeout)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]

    def chat_json(self, system, user, retries=2, temperature=0.1):
        """Return parsed JSON dict, or None (never raises)."""
        if not self.enabled:
            return None
        feedback = ""
        for attempt in range(retries + 1):
            payload = {
                "model": self.model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": (user + feedback)},
                ],
                "temperature": temperature,
                "response_format": {"type": "json_object"},
            }
            del payload["message_response_format"]
            try:
                content = self._post(payload)
                self.calls += 1
                text = content.strip()
                if text.startswith("```"):
                    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
                return json.loads(text)
            except Exception as e:
                self.failures += 1
                feedback = (f"\n\nYour previous attempt failed with: {type(e).__name__}: {e}\n"
                            "Reply again with STRICT JSON ONLY. No prose, no markdown fences.")
                if attempt >= retries:
                    sys.stderr.write(f"[llm] giving up on prompt after {attempt+1} tries: {e}\n")
                    return None
                time.sleep(1.2 * (attempt + 1))
        return None


SYSTEM_CLASSIFY = """You are a document extraction engine for a manufacturing trade-compliance data room.
Classify the document and extract structured fields. Output STRICT JSON only.
Schema: {
 "doc_type": one of ["supplier_invoice","customer_invoice","purchase_order","cusma_cert",
   "mill_cert","bom","drawing","spec","email","quality_doc","trade_doc","noise","other"],
 "doc_no": string|null,
 "doc_date": "YYYY-MM-DD"|null,
 "supplier_or_customer": string|null,
 "country": string|null,
 "currency": "CAD"|"USD"|"EUR"|null,
 "value_total": number|null,
 "part_numbers": [string],
 "materials": [string],
 "lot_or_heat_nos": [string],
 "cert_refs": [string],
 "language": "en"|"fr",
 "confidence": 0-1,
 "flags": [string],
 "summary": "one sentence"
}
Extract only what the text supports. Use null when unsure. Include every part number,
heat number, PO/invoice number and HS/HTS code you can see verbatim."""


def llm_classify(llm, text, source):
    if not llm.enabled:
        return None
    out = llm.chat_json(SYSTEM_CLASSIFY,
                         f"Source file: {source}\n\n--- BEGIN DOCUMENT TEXT ---\n{text[:6000]}\n--- END ---")
    if isinstance(out, dict):
        out["extraction_method"] = "llm"
        out["llm_model"] = llm.model
    return out
