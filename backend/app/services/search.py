import unicodedata


def normalize_search_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.casefold())
    normalized: list[str] = []
    for character in decomposed:
        if unicodedata.category(character) == "Mn":
            if character == "\u0303" and normalized and normalized[-1] == "n":
                normalized.append(character)
            continue
        normalized.append(character)
    return "".join(normalized)


def build_search_document(
    *,
    name: str,
    description: str | None,
    aliases: list[str] | None,
    tags: list[str] | None,
    highlight_note: str | None = None,
) -> str:
    values = [name, description or "", highlight_note or "", *(aliases or []), *(tags or [])]
    return " ".join(normalize_search_text(value) for value in values if value)
