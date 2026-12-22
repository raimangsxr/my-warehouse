from sqlalchemy import and_, false, or_

from app.models.item import Item
from app.services.search import normalize_search_text


def item_search_relevance(item: Item, normalized_q: str, path_text: str) -> int:
    """Return the shared relevance score used by Home and recursive box contents."""
    if not normalized_q:
        return 0

    name = normalize_search_text(item.name)
    aliases = [normalize_search_text(alias) for alias in (item.aliases or [])]
    tags = [normalize_search_text(tag) for tag in (item.tags or [])]
    description = normalize_search_text(item.description or "")
    highlight_note = normalize_search_text(item.highlight_note or "")
    query_terms = normalized_q.split()

    if name == normalized_q:
        return 100
    if name.startswith(normalized_q):
        return 90
    if normalized_q in name:
        return 80
    if len(query_terms) > 1 and all(term in name for term in query_terms):
        return 75
    if any(alias == normalized_q or normalized_q in alias for alias in aliases):
        return 70
    if any(tag == normalized_q or normalized_q in tag for tag in tags):
        return 60
    if normalized_q in highlight_note:
        return 50
    if normalized_q in description or normalized_q in path_text:
        return 50
    if all(term in name or term in description for term in query_terms):
        return 55
    if all(term in name or term in description or term in highlight_note for term in query_terms):
        return 45
    return 0


def item_search_candidate_filter(normalized_q: str, matching_box_ids: set[str]):
    """Filter by the shared search projection, with safe fallbacks for old null rows."""
    terms = normalized_q.split()
    if not terms:
        return false()

    document_matches = and_(*(Item.search_document.contains(term, autoescape=True) for term in terms))
    candidates = [document_matches, Item.search_document.is_(None)]
    if matching_box_ids:
        candidates.append(Item.box_id.in_(matching_box_ids))
    return or_(*candidates)
