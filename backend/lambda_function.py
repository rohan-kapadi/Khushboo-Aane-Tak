"""Andaaz Se backend API (single-file AWS Lambda, Python 3.12)."""

import json
import logging
import os
import re
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from difflib import SequenceMatcher
from urllib.parse import unquote

import boto3
from botocore.config import Config

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Configuration from environment variables (Section 13)
LAMBDA_REGION = (
    os.environ.get("AWS_REGION")
    or boto3.session.Session().region_name
    or "ap-south-1"
)
BUCKET = os.environ.get("BUCKET", "")
TABLE_NAME = os.environ.get("TABLE", "andaaz-recipes")
BEDROCK_REGION = os.environ.get("BEDROCK_REGION", LAMBDA_REGION)
MODEL_ID = os.environ.get("MODEL_ID", "")
POLLY_REGION = os.environ.get("POLLY_REGION", LAMBDA_REGION)
POLLY_VOICE = os.environ.get("POLLY_VOICE", "Kajal")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

_s3_client = None
_dynamo_table = None

SYSTEM_PROMPT = """You are extracting a structured cooking recipe from a spoken transcript (Hindi in Devanagari, Hinglish, or English).
Return ONE valid JSON object with keys: "title", "ingredients", "steps", "vaguePhrases".

Schema:
- "title": string (short recipe title)
- "ingredients": list of objects:
  { "id": "ing1", "name": string, "category": "spice|salt|fat|sweetener|liquid|grain|produce|other", "said": string, "quantity": {"value": number, "unit": string} | null, "phraseId": string | null }
- "steps": list of objects:
  { "n": number, "text": string (clear English), "textHi": string (clear Hindi in Devanagari), "originalQuote": string, "durationMin": number | null, "heat": "low|medium|high" | null, "cues": [{"type": "look|smell|sound|touch", "text": string (English), "textHi": string (Hindi Devanagari)}] }
- "vaguePhrases": list of objects:
  { "id": "vp1", "phrase": string, "kind": "quantity|time|heat|texture", "ingredientId": string | null, "question": string }

Rules:
1. NEVER invent quantities. If the speaker did not say an explicit standard number/unit (or used vague measures like thoda sa, ek katori, ek mutthi, ek chamach, chutki bhar, andaaz se, थोड़ा सा, एक कटोरी, एक मुट्ठी, एक चम्मच, चुटकी भर), set "quantity" to null, link "phraseId" to a vaguePhrases item, and put the vague phrase in "said".
2. Copy the exact spoken words into "said" and "originalQuote".
3. Extract sensory cues (look / smell / sound / touch) into "cues" on the step they belong to.
4. Classify each vague phrase: "kind" = "quantity | time | heat | texture", and for quantities give an ingredient "category" ("spice", "salt", "fat", "sweetener", "liquid", "grain", "produce", "other").
5. Write one short, specific question per vague phrase that a family member could ask dadi.
6. Return JSON only, no prose, no markdown code fences."""

METRIC_UNITS = {"g", "kg", "ml", "l"}
VAGUE_UNITS = {
    "katori", "कटोरी",
    "mutthi", "मुट्ठी", "मुठी",
    "chamach", "chammach", "चम्मच",
    "glass", "गिलास",
    "chutki", "चुटकी",
}

CONTENT_TYPE_EXT = {
    "audio/webm": "webm",
    "audio/mp4": "m4a",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/ogg": "ogg",
}


class DecimalEncoder(json.JSONEncoder):
    """Serialize DynamoDB Decimal values as int or float."""

    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def json_response(status_code: int, body: dict | list | None = None) -> dict:
    """Build an HTTP JSON response without CORS headers (handled by Function URL)."""
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": "" if body is None else json.dumps(body, cls=DecimalEncoder),
    }


def get_s3_client():
    """Return a lazily initialized S3 client configured with SigV4 in Lambda's region."""
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client(
            "s3",
            region_name=LAMBDA_REGION,
            config=Config(signature_version="s3v4"),
        )
    return _s3_client


def get_table():
    """Return a lazily initialized DynamoDB Table resource."""
    global _dynamo_table
    if _dynamo_table is None:
        dynamodb = boto3.resource("dynamodb", region_name=LAMBDA_REGION)
        _dynamo_table = dynamodb.Table(TABLE_NAME)
    return _dynamo_table


def parse_json_body(event: dict) -> dict:
    """Parse JSON request body from API Gateway / Lambda Function URL event."""
    raw_body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        import base64

        raw_body = base64.b64decode(raw_body).decode("utf-8")
    data = json.loads(raw_body)
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object")
    return data


def handle_upload_url(event: dict) -> dict:
    """POST /upload-url: create recipe record (UPLOADED) and return presigned S3 PUT URL."""
    try:
        if not BUCKET:
            return json_response(500, {"error": "BUCKET environment variable is not set"})

        body = parse_json_body(event)
        content_type = (body.get("contentType") or "audio/webm").strip().lower()
        base_content_type = content_type.split(";")[0].strip()
        ext = CONTENT_TYPE_EXT.get(base_content_type, "webm")

        language = (body.get("language") or "hi-IN").strip()
        title = (body.get("title") or "").strip() or "Dadi's Recipe"
        dadi_name = (body.get("dadiName") or "").strip() or "Dadi"

        recipe_id = f"r_{uuid.uuid4().hex[:8]}"
        audio_key = f"audio/{recipe_id}/original.{ext}"
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        item = {
            "recipeId": recipe_id,
            "title": title,
            "dadiName": dadi_name,
            "status": "UPLOADED",
            "error": None,
            "language": language,
            "audioKey": audio_key,
            "transcribeJobName": f"andaaz-{recipe_id}",
            "transcript": None,
            "ingredients": [],
            "steps": [],
            "vaguePhrases": [],
            "calibration": {},
            "createdAt": now_iso,
        }

        get_table().put_item(Item=item)

        upload_url = get_s3_client().generate_presigned_url(
            "put_object",
            Params={
                "Bucket": BUCKET,
                "Key": audio_key,
                "ContentType": content_type,
            },
            ExpiresIn=900,
        )

        return json_response(
            200,
            {
                "recipeId": recipe_id,
                "uploadUrl": upload_url,
                "audioKey": audio_key,
            },
        )
    except json.JSONDecodeError:
        return json_response(400, {"error": "Invalid JSON body"})
    except ValueError as exc:
        return json_response(400, {"error": str(exc)})
    except Exception as exc:
        logger.exception("Error in handle_upload_url")
        return json_response(500, {"error": str(exc)})


def _build_multipart_body(
    fields: list[tuple[str, str]],
    file_field: str,
    filename: str,
    file_bytes: bytes,
    content_type: str,
) -> tuple[bytes, str]:
    """Encode multipart/form-data body using only Python stdlib."""
    boundary = f"----AndaazBoundary{uuid.uuid4().hex}"
    parts: list[bytes] = []

    for name, value in fields:
        parts.append(
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{name}"\r\n\r\n'
                f"{value}\r\n"
            ).encode("utf-8")
        )

    parts.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n"
        ).encode("utf-8")
    )
    parts.append(file_bytes)
    parts.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def _transcribe_with_groq(audio_bytes: bytes, filename: str, language: str) -> dict:
    """Transcribe audio bytes via Groq Whisper API and return text + word timings."""
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY environment variable is not set")

    lang_code = "hi" if language.lower().startswith("hi") else "en"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "webm"
    mime_map = {
        "webm": "audio/webm",
        "m4a": "audio/mp4",
        "mp3": "audio/mpeg",
        "wav": "audio/wav",
        "ogg": "audio/ogg",
    }
    content_type = mime_map.get(ext, "audio/webm")

    body, multipart_ct = _build_multipart_body(
        fields=[
            ("model", "whisper-large-v3-turbo"),
            ("language", lang_code),
            ("response_format", "verbose_json"),
            ("timestamp_granularities[]", "word"),
        ],
        file_field="file",
        filename=filename,
        file_bytes=audio_bytes,
        content_type=content_type,
    )

    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/audio/transcriptions",
        data=body,
        headers={
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": multipart_ct,
            "User-Agent": "AndaazSe/1.0",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Groq Whisper error ({exc.code}): {err_detail}") from exc

    text = (data.get("text") or "").strip()
    words = []
    for item in data.get("words") or []:
        word = (item.get("word") or "").strip()
        start = item.get("start")
        end = item.get("end")
        if word and start is not None and end is not None:
            words.append(
                {
                    "w": word,
                    "start": Decimal(str(round(float(start), 3))),
                    "end": Decimal(str(round(float(end), 3))),
                }
            )

    return {"text": text, "words": words}


def handle_process(event: dict) -> dict:
    """POST /process: transcribe audio from S3 via Groq Whisper and set status EXTRACTING."""
    try:
        if not BUCKET:
            return json_response(500, {"error": "BUCKET environment variable is not set"})

        body = parse_json_body(event)
        recipe_id = (body.get("recipeId") or "").strip()
        if not recipe_id:
            return json_response(400, {"error": "Missing recipeId"})

        table = get_table()
        resp = table.get_item(Key={"recipeId": recipe_id})
        item = resp.get("Item")
        if not item:
            return json_response(404, {"error": "Recipe not found"})

        audio_key = item.get("audioKey")
        if not audio_key:
            return json_response(400, {"error": "Recipe has no audioKey"})

        table.update_item(
            Key={"recipeId": recipe_id},
            UpdateExpression="SET #s = :s, #e = :e",
            ExpressionAttributeNames={"#s": "status", "#e": "error"},
            ExpressionAttributeValues={":s": "TRANSCRIBING", ":e": None},
        )

        try:
            s3_obj = get_s3_client().get_object(Bucket=BUCKET, Key=audio_key)
            audio_bytes = s3_obj["Body"].read()
            filename = audio_key.rsplit("/", 1)[-1]
            language = item.get("language") or "hi-IN"
            transcript_obj = _transcribe_with_groq(audio_bytes, filename, language)
        except Exception as exc:
            table.update_item(
                Key={"recipeId": recipe_id},
                UpdateExpression="SET #s = :s, #e = :e",
                ExpressionAttributeNames={"#s": "status", "#e": "error"},
                ExpressionAttributeValues={":s": "FAILED", ":e": str(exc)},
            )
            return json_response(500, {"error": str(exc)})

        table.update_item(
            Key={"recipeId": recipe_id},
            UpdateExpression="SET transcript = :t, #s = :s, #e = :e",
            ExpressionAttributeNames={"#s": "status", "#e": "error"},
            ExpressionAttributeValues={
                ":t": transcript_obj,
                ":s": "EXTRACTING",
                ":e": None,
            },
        )

        return json_response(200, {"status": "EXTRACTING"})
    except json.JSONDecodeError:
        return json_response(400, {"error": "Invalid JSON body"})
    except ValueError as exc:
        return json_response(400, {"error": str(exc)})
    except Exception as exc:
        logger.exception("Error in handle_process")
        return json_response(500, {"error": str(exc)})


def _to_dynamo(obj):
    """Recursively convert floats to Decimal for DynamoDB compatibility."""
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, list):
        return [_to_dynamo(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _to_dynamo(v) for k, v in obj.items()}
    return obj


def _strip_code_fences(raw_text: str) -> str:
    """Remove optional markdown code fences around JSON."""
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _call_gemini_extract(transcript_text: str) -> dict:
    """Call Gemini REST API with temperature 0 and JSON output, retrying once on failure."""
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set")

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": transcript_text}]}],
        "generationConfig": {
            "temperature": 0,
            "responseMimeType": "application/json",
        },
    }
    body = json.dumps(payload).encode("utf-8")

    last_err = None
    for _attempt in range(2):
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                resp_data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            err_detail = exc.read().decode("utf-8", errors="replace")
            last_err = RuntimeError(f"Gemini API error ({exc.code}): {err_detail}")
            if exc.code in (429, 500, 502, 503, 504):
                continue
            raise last_err from exc

        candidates = resp_data.get("candidates") or []
        parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
        raw_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        cleaned = _strip_code_fences(raw_text)

        try:
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed
            last_err = ValueError("Model returned JSON that is not an object")
        except json.JSONDecodeError as exc:
            last_err = exc

    raise RuntimeError(f"Failed to extract recipe JSON from Gemini: {last_err}")


def _call_groq_extract(transcript_text: str) -> dict:
    """Fallback extraction via Groq Chat Completions (llama-3.3-70b-versatile)."""
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY environment variable is not set")

    payload = {
        "model": "llama-3.3-70b-versatile",
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": transcript_text},
        ],
    }
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "AndaazSe/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Groq LLM error ({exc.code}): {err_detail}") from exc

    choices = resp_data.get("choices") or []
    raw_text = ((choices[0].get("message") or {}).get("content") or "") if choices else ""
    parsed = json.loads(_strip_code_fences(raw_text))
    if not isinstance(parsed, dict):
        raise ValueError("Groq returned JSON that is not an object")
    return parsed


def _extract_recipe_json(transcript_text: str) -> dict:
    """Try Gemini first, then automatically fall back to Groq on transient errors."""
    if GEMINI_API_KEY:
        try:
            return _call_gemini_extract(transcript_text)
        except Exception as gemini_err:
            if GROQ_API_KEY:
                logger.warning("Gemini extraction failed (%s); falling back to Groq", gemini_err)
                return _call_groq_extract(transcript_text)
            raise
    return _call_groq_extract(transcript_text)


def _normalize_phrase(text: str) -> str:
    """Normalize a spoken phrase while preserving Devanagari combining marks."""
    cleaned = re.sub(r"[,.;:!?\"'()\-।॥/]+", " ", (text or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _resolve_vague_quantity(phrase: str, category: str) -> dict:
    """Deterministic vague-phrase resolver from Section 10 of project.md."""
    norm = _normalize_phrase(phrase)
    cat = (category or "other").strip().lower()

    if any(k in norm for k in ("andaaz", "andaz", "swaad", "by eye", "to taste", "अंदाज", "अंदाज़", "स्वाद")):
        return {
            "value": None,
            "unit": "to taste / by eye",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("chutki", "pinch", "चुटकी")):
        return {
            "value": Decimal("1"),
            "unit": "pinch",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("chhota chamach", "chota chamach", "chhoti chammach", "छोटा चम्मच", "छोटी चम्मच")):
        return {
            "value": Decimal("1"),
            "unit": "tsp",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("chamach", "chammach", "spoon", "चम्मच")):
        return {
            "value": Decimal("1"),
            "unit": "tbsp",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("katori", "कटोरी")):
        return {
            "value": Decimal("150"),
            "unit": "ml",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("glass", "गिलास")):
        return {
            "value": Decimal("200"),
            "unit": "ml",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("mutthi", "मुट्ठी", "मुठी")):
        return {
            "value": Decimal("45"),
            "unit": "g",
            "basis": "estimated",
            "confidence": "low",
        }
    if any(k in norm for k in ("thoda", "thodi", "thode", "zara", "little", "some", "थोड़ा", "थोड़ी", "थोड़े", "ज़रा")):
        if cat in ("spice", "salt"):
            return {
                "value": Decimal("0.5"),
                "unit": "tsp",
                "basis": "estimated",
                "confidence": "low",
            }
        return {
            "value": Decimal("1"),
            "unit": "tbsp",
            "basis": "estimated",
            "confidence": "low",
        }

    return {
        "value": None,
        "unit": "to taste / by eye",
        "basis": "estimated",
        "confidence": "low",
    }


def _norm_tokens(text: str) -> list[str]:
    """Tokenize text into lowercase alphanumeric/Unicode word tokens."""
    return [t for t in re.split(r"[\s,.;:!?\"'()\-]+", (text or "").lower()) if t]


def _align_clip(original_quote: str, words: list[dict]) -> dict | None:
    """Fuzzy-match the first 4-5 words of originalQuote against transcript.words."""
    if not original_quote or not words:
        return None

    quote_tokens = _norm_tokens(original_quote)
    if not quote_tokens:
        return None

    anchor_len = min(5, len(quote_tokens))
    anchor = " ".join(quote_tokens[:anchor_len])
    word_tokens = [_norm_tokens(w.get("w", "")) for w in words]
    flat_words = [wt[0] if wt else "" for wt in word_tokens]

    best_idx = -1
    best_score = 0.0
    for i in range(max(1, len(flat_words) - anchor_len + 1)):
        window = " ".join(flat_words[i : i + anchor_len])
        score = SequenceMatcher(None, anchor, window).ratio()
        if score > best_score:
            best_score = score
            best_idx = i

    if best_idx < 0 or best_score < 0.55:
        return None

    end_idx = min(len(words) - 1, best_idx + max(anchor_len, len(quote_tokens)) - 1)
    start_val = words[best_idx].get("start")
    end_val = words[end_idx].get("end")
    if start_val is None or end_val is None:
        return None

    return {
        "start": Decimal(str(start_val)),
        "end": Decimal(str(end_val)),
    }


def _normalize_and_enrich_recipe(
    extracted: dict, existing_item: dict, words: list[dict]
) -> dict:
    """Validate extracted JSON, fill defaults, run deterministic resolver, and align clips."""
    title = (extracted.get("title") or "").strip() or existing_item.get("title") or "Dadi's Recipe"

    raw_phrases = extracted.get("vaguePhrases")
    if not isinstance(raw_phrases, list):
        raw_phrases = []
    vague_phrases = []
    phrase_by_id = {}
    for idx, vp in enumerate(raw_phrases, start=1):
        if not isinstance(vp, dict):
            continue
        vp_id = str(vp.get("id") or f"vp{idx}")
        kind = str(vp.get("kind") or "quantity").lower()
        if kind not in ("quantity", "time", "heat", "texture"):
            kind = "quantity"
        vp_obj = {
            "id": vp_id,
            "phrase": str(vp.get("phrase") or "").strip(),
            "kind": kind,
            "ingredientId": vp.get("ingredientId"),
            "question": str(vp.get("question") or "").strip()
            or f"How much is dadi's '{vp.get('phrase', 'this')}'?",
            "resolved": False,
        }
        vague_phrases.append(vp_obj)
        phrase_by_id[vp_id] = vp_obj

    raw_ingredients = extracted.get("ingredients")
    if not isinstance(raw_ingredients, list):
        raw_ingredients = []
    ingredients = []
    for idx, ing in enumerate(raw_ingredients, start=1):
        if not isinstance(ing, dict):
            continue
        ing_id = str(ing.get("id") or f"ing{idx}")
        category = str(ing.get("category") or "other").lower()
        said = str(ing.get("said") or "").strip()
        phrase_id = ing.get("phraseId")
        qty = ing.get("quantity")
        qty_unit = str(qty.get("unit") or "").strip().lower() if isinstance(qty, dict) else ""

        if isinstance(qty, dict) and qty.get("value") is not None and qty_unit not in VAGUE_UNITS:
            resolved_qty = {
                "value": Decimal(str(qty["value"])),
                "unit": str(qty.get("unit") or "").strip(),
                "basis": "said",
                "confidence": "high",
            }
        else:
            vp_match = phrase_by_id.get(phrase_id) if phrase_id else None
            phrase_text = (vp_match.get("phrase") if vp_match else "") or said
            resolved_qty = _resolve_vague_quantity(phrase_text, category)
            if not phrase_id:
                new_vp_id = f"vp{len(vague_phrases) + 1}"
                ing_name = str(ing.get("name") or "").strip() or f"Ingredient {idx}"
                new_vp = {
                    "id": new_vp_id,
                    "phrase": said or qty_unit,
                    "kind": "quantity",
                    "ingredientId": ing_id,
                    "question": f"How much {ing_name} is dadi's '{said or qty_unit}'?",
                    "resolved": False,
                }
                vague_phrases.append(new_vp)
                phrase_by_id[new_vp_id] = new_vp
                phrase_id = new_vp_id

        ingredients.append(
            {
                "id": ing_id,
                "name": str(ing.get("name") or "").strip() or f"Ingredient {idx}",
                "category": category,
                "said": said,
                "quantity": resolved_qty,
                "phraseId": phrase_id,
            }
        )

    raw_steps = extracted.get("steps")
    if not isinstance(raw_steps, list):
        raw_steps = []
    steps = []
    for idx, st in enumerate(raw_steps, start=1):
        if not isinstance(st, dict):
            continue
        original_quote = str(st.get("originalQuote") or "").strip()
        raw_cues = st.get("cues") if isinstance(st.get("cues"), list) else []
        cues = []
        for cue in raw_cues:
            if not isinstance(cue, dict):
                continue
            c_type = str(cue.get("type") or "look").lower()
            if c_type not in ("look", "smell", "sound", "touch"):
                c_type = "look"
            c_text = str(cue.get("text") or "").strip()
            c_text_hi = str(cue.get("textHi") or "").strip() or c_text
            if c_text:
                cues.append({"type": c_type, "text": c_text, "textHi": c_text_hi})

        dur = st.get("durationMin")
        duration_min = Decimal(str(dur)) if isinstance(dur, (int, float)) else None
        heat = st.get("heat")
        if heat not in ("low", "medium", "high"):
            heat = None

        steps.append(
            {
                "n": int(st.get("n") or idx),
                "text": str(st.get("text") or "").strip(),
                "textHi": str(st.get("textHi") or "").strip() or str(st.get("text") or "").strip(),
                "originalQuote": original_quote,
                "clip": _align_clip(original_quote, words),
                "durationMin": duration_min,
                "heat": heat,
                "cues": cues,
            }
        )

    return _to_dynamo(
        {
            "title": title,
            "ingredients": ingredients,
            "steps": steps,
            "vaguePhrases": vague_phrases,
        }
    )


def handle_get_recipe(recipe_id: str) -> dict:
    """GET /recipe/{id}: fetch recipe item and run extraction if status is EXTRACTING."""
    try:
        if not recipe_id:
            return json_response(400, {"error": "Missing recipeId"})

        table = get_table()
        resp = table.get_item(Key={"recipeId": recipe_id})
        item = resp.get("Item")
        if not item:
            return json_response(404, {"error": "Recipe not found"})

        if item.get("status") == "EXTRACTING":
            transcript = item.get("transcript") or {}
            transcript_text = (transcript.get("text") or "").strip()
            words = transcript.get("words") or []

            if not transcript_text:
                reason = "Transcript text is empty"
                table.update_item(
                    Key={"recipeId": recipe_id},
                    UpdateExpression="SET #s = :s, #e = :e",
                    ExpressionAttributeNames={"#s": "status", "#e": "error"},
                    ExpressionAttributeValues={":s": "FAILED", ":e": reason},
                )
                item["status"] = "FAILED"
                item["error"] = reason
                return json_response(200, item)

            try:
                extracted = _extract_recipe_json(transcript_text)
                enriched = _normalize_and_enrich_recipe(extracted, item, words)
            except Exception as exc:
                reason = str(exc)
                table.update_item(
                    Key={"recipeId": recipe_id},
                    UpdateExpression="SET #s = :s, #e = :e",
                    ExpressionAttributeNames={"#s": "status", "#e": "error"},
                    ExpressionAttributeValues={":s": "FAILED", ":e": reason},
                )
                item["status"] = "FAILED"
                item["error"] = reason
                return json_response(200, item)

            table.update_item(
                Key={"recipeId": recipe_id},
                UpdateExpression=(
                    "SET title = :ti, ingredients = :ing, steps = :st, "
                    "vaguePhrases = :vp, #s = :s, #e = :e"
                ),
                ExpressionAttributeNames={"#s": "status", "#e": "error"},
                ExpressionAttributeValues={
                    ":ti": enriched["title"],
                    ":ing": enriched["ingredients"],
                    ":st": enriched["steps"],
                    ":vp": enriched["vaguePhrases"],
                    ":s": "READY",
                    ":e": None,
                },
            )
            item["title"] = enriched["title"]
            item["ingredients"] = enriched["ingredients"]
            item["steps"] = enriched["steps"]
            item["vaguePhrases"] = enriched["vaguePhrases"]
            item["status"] = "READY"
            item["error"] = None

        return json_response(200, item)
    except Exception as exc:
        logger.exception("Error in handle_get_recipe")
        return json_response(500, {"error": str(exc)})


def _calibration_key(phrase: str) -> str:
    """Derive a clean calibration key from a vague phrase (e.g. 'ek mutthi' -> 'mutthi')."""
    norm = _normalize_phrase(phrase)
    for prefix in ("ek ", "a ", "one "):
        if norm.startswith(prefix):
            norm = norm[len(prefix) :].strip()
    return norm or "custom"


def _apply_calibration_to_steps(
    steps: list[dict],
    phrase_raw: str,
    ing_names: list[str],
    value_str: str,
    unit: str,
) -> list[dict]:
    """Replace calibrated vague phrases in step text and textHi with exact quantities."""
    replacement = f"{value_str} {unit}".strip()
    phrase_clean = (phrase_raw or "").strip()
    # Split e.g. "थोड़ा सा घी" -> quantifier part if needed
    eng_vague_prefixes = (
        r"(?:a\s+little(?:\s+bit\s+of)?|a\s+dash\s+of|a\s+pinch\s+of|"
        r"a\s+handful\s+of|a\s+katori\s+of|one\s+katori\s+of|some)"
    )

    for step in steps:
        for field in ("text", "textHi"):
            txt = step.get(field)
            if not txt or not isinstance(txt, str):
                continue

            updated = txt
            if phrase_clean:
                # If phrase_clean ends with one of the ingredient names (e.g. "थोड़ा सा घी"), keep the ingredient name
                rep_text = replacement
                for name in ing_names:
                    n_clean = (name or "").strip()
                    if n_clean and phrase_clean.lower().endswith(n_clean.lower()) and phrase_clean.lower() != n_clean.lower():
                        rep_text = f"{replacement} {n_clean}"
                        break
                updated = re.sub(
                    re.escape(phrase_clean),
                    lambda _m: rep_text,
                    updated,
                    flags=re.IGNORECASE,
                )

            # Also replace English vague quantifier right before an ingredient name
            for name in ing_names:
                n_clean = (name or "").strip()
                if not n_clean:
                    continue
                # Extract core word (e.g., "Red winter carrots (grated)" -> "carrots")
                core = re.sub(r"\([^)]*\)", "", n_clean).strip()
                if core:
                    pattern = rf"\b{eng_vague_prefixes}\s+(?={re.escape(core)})"
                    updated = re.sub(
                        pattern,
                        f"{replacement} ",
                        updated,
                        flags=re.IGNORECASE,
                    )

            step[field] = updated
    return steps


def handle_resolve(event: dict) -> dict:
    """POST /resolve: calibrate a vague phrase and update matching ingredients."""
    try:
        body = parse_json_body(event)
        recipe_id = (body.get("recipeId") or "").strip()
        phrase_id = (body.get("phraseId") or "").strip()
        raw_value = body.get("value")
        unit = (body.get("unit") or "").strip()

        if not recipe_id or not phrase_id or raw_value is None or not unit:
            return json_response(
                400, {"error": "recipeId, phraseId, value, and unit are required"}
            )

        value_dec = Decimal(str(raw_value))
        confidence = "high" if unit.lower() in METRIC_UNITS else "medium"

        table = get_table()
        resp = table.get_item(Key={"recipeId": recipe_id})
        item = resp.get("Item")
        if not item:
            return json_response(404, {"error": "Recipe not found"})

        vague_phrases = item.get("vaguePhrases") or []
        ingredients = item.get("ingredients") or []
        steps = item.get("steps") or []
        calibration = item.get("calibration") or {}

        target_phrase_norm = None
        target_phrase_raw = None
        for vp in vague_phrases:
            if vp.get("id") == phrase_id:
                vp["resolved"] = True
                target_phrase_raw = vp.get("phrase") or ""
                target_phrase_norm = _normalize_phrase(target_phrase_raw)
                break

        if target_phrase_norm is None:
            return json_response(404, {"error": "Vague phrase not found"})

        matching_phrase_ids = {phrase_id}
        for vp in vague_phrases:
            if _normalize_phrase(vp.get("phrase") or "") == target_phrase_norm:
                vp["resolved"] = True
                if vp.get("id"):
                    matching_phrase_ids.add(vp["id"])

        matched_ing_names = []
        for ing in ingredients:
            ing_phrase_id = ing.get("phraseId")
            ing_said_norm = _normalize_phrase(ing.get("said") or "")
            if ing_phrase_id in matching_phrase_ids or (
                target_phrase_norm and ing_said_norm == target_phrase_norm
            ):
                ing["quantity"] = {
                    "value": value_dec,
                    "unit": unit,
                    "basis": "calibrated",
                    "confidence": confidence,
                }
                if ing.get("name"):
                    matched_ing_names.append(ing["name"])

        val_display = str(int(value_dec)) if value_dec % 1 == 0 else str(value_dec)
        steps = _apply_calibration_to_steps(
            steps,
            target_phrase_raw,
            matched_ing_names,
            val_display,
            unit,
        )

        cal_key = _calibration_key(target_phrase_raw)
        calibration[cal_key] = {"value": value_dec, "unit": unit}

        table.update_item(
            Key={"recipeId": recipe_id},
            UpdateExpression="SET ingredients = :ing, steps = :st, vaguePhrases = :vp, calibration = :cal",
            ExpressionAttributeValues={
                ":ing": ingredients,
                ":st": steps,
                ":vp": vague_phrases,
                ":cal": calibration,
            },
        )

        item["ingredients"] = ingredients
        item["steps"] = steps
        item["vaguePhrases"] = vague_phrases
        item["calibration"] = calibration
        return json_response(200, item)
    except json.JSONDecodeError:
        return json_response(400, {"error": "Invalid JSON body"})
    except Exception as exc:
        logger.exception("Error in handle_resolve")
        return json_response(500, {"error": str(exc)})


def handle_audio_url(recipe_id: str) -> dict:
    """GET /audio-url/{id}: return a 1-hour presigned S3 GET URL for the recipe audio."""
    try:
        if not BUCKET:
            return json_response(500, {"error": "BUCKET environment variable is not set"})
        if not recipe_id:
            return json_response(400, {"error": "Missing recipeId"})

        resp = get_table().get_item(Key={"recipeId": recipe_id})
        item = resp.get("Item")
        if not item:
            return json_response(404, {"error": "Recipe not found"})

        audio_key = item.get("audioKey")
        if not audio_key:
            return json_response(404, {"error": "Audio not available for this recipe"})

        url = get_s3_client().generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET, "Key": audio_key},
            ExpiresIn=3600,
        )
        return json_response(200, {"url": url})
    except Exception as exc:
        logger.exception("Error in handle_audio_url")
        return json_response(500, {"error": str(exc)})


def handle_not_implemented() -> dict:
    """Return 501 for routes not yet implemented."""
    try:
        return json_response(501, {"error": "not implemented"})
    except Exception as exc:
        return json_response(500, {"error": str(exc)})


def lambda_handler(event: dict, context) -> dict:
    """Main Lambda Function URL entrypoint."""
    try:
        method = event["requestContext"]["http"]["method"].upper()
        raw_path = event.get("rawPath") or "/"
        path = raw_path.rstrip("/") or "/"

        if method == "OPTIONS":
            return {"statusCode": 200, "body": ""}

        if method == "POST" and path == "/upload-url":
            return handle_upload_url(event)

        if method == "POST" and path == "/process":
            return handle_process(event)

        if method == "GET" and path.startswith("/recipe/"):
            recipe_id = unquote(path[len("/recipe/"):]).strip("/")
            if "/" in recipe_id or not recipe_id:
                return json_response(404, {"error": "Not found"})
            return handle_get_recipe(recipe_id)

        if method == "POST" and path == "/resolve":
            return handle_resolve(event)

        if method == "POST" and path == "/speak":
            return handle_not_implemented()

        if method == "GET" and path.startswith("/audio-url/"):
            audio_id = unquote(path[len("/audio-url/"):]).strip("/")
            if "/" in audio_id or not audio_id:
                return json_response(404, {"error": "Not found"})
            return handle_audio_url(audio_id)

        return json_response(404, {"error": "Not found"})
    except Exception as exc:
        logger.exception("Unhandled error in lambda_handler")
        return json_response(500, {"error": str(exc)})
