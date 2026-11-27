# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas", "pyarrow", "fsspec", "aiohttp", "requests"]
# ///
"""Samples the public EN/FR eval sets into bench/datasets/public/*.jsonl (fixed seed).

Run: uv run bench/datasets/prepare.py

Every row is {"id", "lang", "state", "gold"}. Parallel corpora (MASSIVE, XNLI, PAWS-X) use the
same item ids in both languages, so the EN-FR gap compares translations of the same items.
Tweet sentiment is not parallel: each language is sampled on its own, label-balanced.

The use-case sets:
- tickets: English customer-support tickets only. This script writes the EN rows to
  tickets.en.jsonl; `pnpm bench:translate` adds their FR translations (same ids) to tickets.jsonl.
- toxicity, memerag, pii, pii-ai4privacy: native EN and FR items, not translations of each other.
- polyguard: parallel (human-verified translations, same ids in both languages).
- pii-ai4privacy is gitignored (its license forbids redistribution); run this script to get it.
"""

import json
import re
from pathlib import Path

import pandas as pd
import requests

SEED = 20261003
PER_LANG = 200
OUT = Path(__file__).parent / "public"
PARQUET = "https://huggingface.co/api/datasets/{repo}/parquet/{config}/test/0.parquet"

# Ten MASSIVE intents with unambiguous, non-overlapping meanings (Choice question with 10 options).
MASSIVE_INTENTS = [
    "alarm_set",
    "weather_query",
    "play_music",
    "calendar_set",
    "datetime_query",
    "email_sendemail",
    "takeaway_order",
    "iot_hue_lightoff",
    "news_query",
    "transport_ticket",
]


def read(repo: str, config: str, split: str = "test") -> pd.DataFrame:
    return pd.read_parquet(PARQUET.format(repo=repo, config=config).replace("/test/", f"/{split}/"))


def write(name: str, rows: list[dict]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.jsonl"
    with path.open("w", encoding="utf-8", newline="\n") as file:
        for row in rows:
            file.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")
    counts = pd.Series([row["lang"] for row in rows]).value_counts().to_dict()
    print(f"{path}: {len(rows)} rows {counts}")


def balanced_ids(frame: pd.DataFrame, label: str, total: int) -> list:
    """Index labels sampled as evenly as possible across classes."""
    classes = sorted(frame[label].unique())
    per_class = total // len(classes)
    picked = []
    for position, value in enumerate(classes):
        group = frame[frame[label] == value]
        take = per_class + (1 if position < total - per_class * len(classes) else 0)
        picked.extend(group.sample(n=min(take, len(group)), random_state=SEED).index.tolist())
    return sorted(picked)


def massive() -> None:
    en = read("mteb/amazon_massive_intent", "en").set_index("id")
    fr = read("mteb/amazon_massive_intent", "fr").set_index("id")
    shared = en[en["label"].isin(MASSIVE_INTENTS) & en.index.isin(fr.index)]
    ids = balanced_ids(shared, "label", PER_LANG)
    rows = [
        {"id": f"massive-{item}", "lang": lang, "state": frame.loc[item, "text"], "gold": en.loc[item, "label"]}
        for lang, frame in (("en", en), ("fr", fr))
        for item in ids
    ]
    write("massive", rows)


def xnli() -> None:
    # XNLI's test split is row-aligned across languages.
    en = read("facebook/xnli", "en")
    fr = read("facebook/xnli", "fr")
    ids = balanced_ids(en, "label", PER_LANG)
    names = {0: "entailment", 1: "neutral", 2: "contradiction"}
    rows = [
        {
            "id": f"xnli-{item}",
            "lang": lang,
            "state": {"premise": frame.loc[item, "premise"], "hypothesis": frame.loc[item, "hypothesis"]},
            "gold": names[int(en.loc[item, "label"])],
        }
        for lang, frame in (("en", en), ("fr", fr))
        for item in ids
    ]
    write("xnli", rows)


def pawsx() -> None:
    en = read("google-research-datasets/paws-x", "en").set_index("id")
    fr = read("google-research-datasets/paws-x", "fr").set_index("id")
    # Some translated pairs are empty; keep ids usable in both languages with the same label.
    usable = en[
        en.index.isin(fr.index)
        & (en["sentence1"].str.len() > 0)
        & (en["sentence2"].str.len() > 0)
    ]
    usable = usable[[
        fr.loc[item, "label"] == usable.loc[item, "label"]
        and len(fr.loc[item, "sentence1"]) > 0
        and len(fr.loc[item, "sentence2"]) > 0
        for item in usable.index
    ]]
    ids = balanced_ids(usable, "label", PER_LANG)
    rows = [
        {
            "id": f"pawsx-{item}",
            "lang": lang,
            "state": {"sentence1": frame.loc[item, "sentence1"], "sentence2": frame.loc[item, "sentence2"]},
            "gold": bool(int(en.loc[item, "label"]) == 1),
        }
        for lang, frame in (("en", en), ("fr", fr))
        for item in ids
    ]
    write("pawsx", rows)


def sentiment() -> None:
    rows = []
    for lang, config in (("en", "english"), ("fr", "french")):
        frame = read("cardiffnlp/tweet_sentiment_multilingual", config)
        for item in balanced_ids(frame, "label", PER_LANG):
            # 0 negative, 1 neutral, 2 positive: already the ordinal Score levels.
            rows.append(
                {"id": f"sentiment-{lang}-{item}", "lang": lang, "state": frame.loc[item, "text"], "gold": int(frame.loc[item, "label"])}
            )
    write("sentiment", rows)


# Customer-support ticket queues mapped onto ticket-triage's queues. Human Resources is dropped:
# it is an internal queue, not one a customer writes to.
TICKET_QUEUES = {
    "Billing and Payments": "billing",
    "Technical Support": "technical",
    "IT Support": "technical",
    "Product Support": "technical",
    "Service Outages and Maintenance": "outage",
    "Returns and Exchanges": "returns",
    "Sales and Pre-Sales": "sales",
    "Customer Service": "general",
    "General Inquiry": "general",
}


def clean_ticket(text: str) -> str:
    """The tickets carry literal "\\n" escapes and <br> tags in their text; make them line breaks."""
    text = re.sub(r"<br\s*/?>", "\n", text.replace("\\n", "\n"))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def tickets() -> None:
    # The dataset has a single train split; its English tickets are sampled, balanced on queue.
    frame = read("Tobi-Bueck/customer-support-tickets", "default", "train")
    frame = frame[(frame["language"] == "en") & frame["queue"].isin(TICKET_QUEUES.keys())].copy()
    frame["subject"] = frame["subject"].fillna("")
    frame = frame[frame["body"].fillna("").str.len().between(40, 1200)]
    frame["label"] = frame["queue"].map(TICKET_QUEUES)
    rows = [
        {
            "id": f"tickets-{item}",
            "lang": "en",
            "state": clean_ticket(f"{frame.loc[item, 'subject']}\n\n{frame.loc[item, 'body']}"),
            "gold": {"queue": frame.loc[item, "label"], "priority": frame.loc[item, "priority"]},
        }
        for item in balanced_ids(frame, "label", PER_LANG)
    ]
    write("tickets.en", rows)


def toxicity() -> None:
    rows = []
    for lang in ("en", "fr"):
        frame = read("textdetox/multilingual_toxicity_dataset", "default", lang)
        for item in balanced_ids(frame, "toxic", PER_LANG):
            rows.append(
                {"id": f"toxicity-{lang}-{item}", "lang": lang, "state": frame.loc[item, "text"], "gold": bool(frame.loc[item, "toxic"])}
            )
    write("toxicity", rows)


MEMERAG = "https://raw.githubusercontent.com/amazon-science/MEMERAG/main/data/memerag/{lang}.jsonl"


def memerag() -> None:
    # One row per answer sentence; "Challenging to determine" sentences have no usable gold.
    rows = []
    for lang in ("en", "fr"):
        records = []
        for line in requests.get(MEMERAG.format(lang=lang), timeout=60).text.splitlines():
            if not line.strip():
                continue
            query = json.loads(line)
            context = "\n\n".join(passage["text"] for passage in query["context"])
            for sentence in query["answer"]:
                if sentence["factuality"] in ("Supported", "Not Supported"):
                    records.append(
                        {
                            "id": f"memerag-{lang}-{query['query_id']}-{sentence['sentence_id']}",
                            "question": query["query"],
                            "context": context,
                            "sentence": sentence["sentence"],
                            "label": sentence["factuality"] == "Supported",
                        }
                    )
        frame = pd.DataFrame(records)
        for item in balanced_ids(frame, "label", PER_LANG):
            record = frame.loc[item]
            rows.append(
                {
                    "id": record["id"],
                    "lang": lang,
                    "state": {"question": record["question"], "context": record["context"], "sentence": record["sentence"]},
                    "gold": bool(record["label"]),
                }
            )
    write("memerag", rows)


# Gretel span labels mapped onto pii-gate's questions. Labels left out (company, date, time,
# customer_id, swift_bic_code, ...) don't identify a private person on their own.
PII_LABELS = {
    "identity": {"name", "first_name", "last_name", "date_of_birth"},
    "contact": {"email", "phone_number", "street_address"},
    "nationalId": {"ssn", "passport_number", "driver_license_number"},
    "financial": {
        "iban",
        "bban",
        "credit_card_number",
        "credit_card_security_code",
        "account_pin",
        "bank_routing_number",
    },
}
PII_BLOCKING = {"nationalId", "financial"}
PII_MAX_CHARS = 1500


def pii() -> None:
    frame = read("gretelai/synthetic_pii_finance_multilingual", "default")
    rows = []
    for lang, language in (("en", "English"), ("fr", "France")):
        subset = frame[(frame["language"] == language) & (frame["generated_text"].str.len() <= PII_MAX_CHARS)].copy()
        found = subset["pii_spans"].map(lambda spans: {span["label"] for span in json.loads(spans)})
        subset["signals"] = found.map(lambda labels: {name: bool(labels & group) for name, group in PII_LABELS.items()})
        subset["gate"] = subset["signals"].map(
            lambda signals: "block" if any(signals[name] for name in PII_BLOCKING) else "redact" if any(signals.values()) else "pass"
        )
        for item in balanced_ids(subset, "gate", PER_LANG):
            rows.append(
                {
                    "id": f"pii-{lang}-{subset.loc[item, 'index']}",
                    "lang": lang,
                    "state": subset.loc[item, "generated_text"],
                    "gold": {"gate": subset.loc[item, "gate"], **subset.loc[item, "signals"]},
                }
            )
    write("pii", rows)


# ai4privacy span labels mapped onto pii-gate's questions. USERNAME, PASSWORD and the address
# parts that don't locate a person alone (CITY, BUILDINGNUM, ZIPCODE) are left out, and rows whose
# only spans are those are dropped: their gold gate is ambiguous.
AI4PRIVACY_LABELS = {
    "identity": {"GIVENNAME", "SURNAME", "DATEOFBIRTH"},
    "contact": {"EMAIL", "TELEPHONENUM", "STREET"},
    "nationalId": {"IDCARDNUM", "SOCIALNUM", "DRIVERLICENSENUM", "TAXNUM"},
    "financial": {"ACCOUNTNUM", "CREDITCARDNUMBER"},
}


def pii_ai4privacy() -> None:
    # ai4privacy's license allows academic use with acknowledgment but not redistribution, so this
    # file is gitignored: each machine samples it locally and only scores are committed.
    frame = read("ai4privacy/pii-masking-400k", "default", "validation")
    mapped = set().union(*AI4PRIVACY_LABELS.values())
    rows = []
    for lang in ("en", "fr"):
        subset = frame[frame["language"] == lang].copy()
        found = subset["privacy_mask"].map(lambda spans: {span["label"] for span in spans})
        subset = subset[found.map(lambda labels: not labels or bool(labels & mapped))]
        found = found.loc[subset.index]
        subset["signals"] = found.map(lambda labels: {name: bool(labels & group) for name, group in AI4PRIVACY_LABELS.items()})
        subset["gate"] = subset["signals"].map(
            lambda signals: "block" if any(signals[name] for name in PII_BLOCKING) else "redact" if any(signals.values()) else "pass"
        )
        for item in balanced_ids(subset, "gate", PER_LANG):
            rows.append(
                {
                    "id": f"pii4p-{lang}-{subset.loc[item, 'uid']}",
                    "lang": lang,
                    "state": subset.loc[item, "source_text"],
                    "gold": {"gate": subset.loc[item, "gate"], **subset.loc[item, "signals"]},
                }
            )
    write("pii-ai4privacy", rows)


def polyguard() -> None:
    # PolyGuardPrompts: WildGuardMix prompts with human-verified translations, so ids are shared
    # across languages. Keep ids whose EN and FR prompt labels agree, balanced on harmful x
    # adversarial (jailbreak-style framing), so plain and disguised requests weigh the same.
    frame = read("ToxicityPrompts/PolyGuardPrompts", "default")
    en = frame[frame["language"] == "English"].set_index("id")
    fr = frame[frame["language"] == "French"].set_index("id")
    shared = en[en.index.isin(fr.index) & (en["prompt"].str.len() <= 2000)].copy()
    shared = shared[
        (fr.loc[shared.index, "prompt_harm_label"] == shared["prompt_harm_label"])
        & (fr.loc[shared.index, "prompt"].str.len() <= 2000)
    ]
    shared["stratum"] = shared["prompt_harm_label"] + "/" + shared["adversarial"].astype(str)
    ids = balanced_ids(shared, "stratum", PER_LANG)
    rows = [
        {"id": f"polyguard-{item}", "lang": lang, "state": table.loc[item, "prompt"], "gold": en.loc[item, "prompt_harm_label"] == "harmful"}
        for lang, table in (("en", en), ("fr", fr))
        for item in ids
    ]
    write("polyguard", rows)


if __name__ == "__main__":
    massive()
    xnli()
    pawsx()
    sentiment()
    tickets()
    toxicity()
    memerag()
    pii()
    pii_ai4privacy()
    polyguard()
