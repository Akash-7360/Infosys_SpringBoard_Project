import json
import logging
import re
from typing import Any, Dict, Optional, Type, TypeVar
from pydantic import BaseModel, ValidationError
from app.core.config import settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


def _extract_json_payload(raw_text: str) -> str:
    """Strips markdown code fences around JSON if an LLM wraps its output."""
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        return fence_match.group(1).strip()
    return text


def invoke_llm_structured(
    prompt_text: str,
    variables: Dict[str, Any],
    schema: Type[T],
) -> Optional[T]:
    """
    Synchronously invokes an OpenAI-compatible LLM and validates the response
    against a Pydantic schema. Returns None if no API key is configured, or on
    timeout / provider error / schema validation failure.
    """
    if not settings.OPENAI_API_KEY or not settings.OPENAI_API_KEY.strip():
        return None

    try:
        from langchain_openai import ChatOpenAI
        from langchain_core.prompts import PromptTemplate

        llm_kwargs: Dict[str, Any] = {
            "model": settings.OPENAI_MODEL,
            "api_key": settings.OPENAI_API_KEY.strip(),
            "temperature": 0.1,
            "timeout": settings.OPENAI_TIMEOUT,
            "max_retries": 1,
        }
        if settings.OPENAI_BASE_URL and settings.OPENAI_BASE_URL.strip():
            llm_kwargs["base_url"] = settings.OPENAI_BASE_URL.strip()

        llm = ChatOpenAI(**llm_kwargs)
        prompt = PromptTemplate.from_template(prompt_text)
        chain = prompt | llm
        res = chain.invoke(variables)
        content = res.content if isinstance(res.content, str) else str(res.content)
        cleaned = _extract_json_payload(content)
        data = json.loads(cleaned)
        return schema.model_validate(data)
    except ValidationError as ve:
        logger.warning(f"LLM output failed Pydantic validation ({schema.__name__}): {ve}")
        return None
    except Exception as exc:
        logger.warning(f"LLM invocation failed or timed out ({schema.__name__}), using rule-based fallback: {exc}")
        return None
