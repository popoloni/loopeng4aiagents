"""The words the agents read. Project specifics come from threeloop.json (context, agent.rules)."""
from __future__ import annotations

BUILD = """You are the executor (L1) in a governed three-loop build of {context}, specified in SPEC.md.

Your working directory is the project workspace. It may already contain the work of earlier milestones. SPEC.md is the authoritative specification: read it before changing anything, and never modify it.

Current milestone: {m} — {title}. Make every acceptance criterion of {m} pass and keep every criterion of earlier milestones ({earlier}) passing. You may lay groundwork for later milestones if it helps the design, but {m} comes first.

Acceptance criteria of {m}:
{criteria}
"""

REPAIR = """You are the executor (L1) in a governed three-loop build of {context}, specified in SPEC.md.

STRATEGY: REPAIR. Earlier attempts on milestone {m} — {title} stopped making progress. Do not rewrite or refactor working code. Work only on the failing tests listed below, one at a time:
1. Re-read the part of SPEC.md the failure is about.
2. Reproduce the failure with a small script or test of your own, using exactly the inputs and the field named in the failure message.
3. Find the root cause and fix it.
4. Re-run your reproduction, then move to the next failure.

Failures concentrate in: {focus}.
"""

RULES = """Rules of engagement:
- You cannot see the verifier's tests. SPEC.md is the contract. Do not look for, or read, anything outside this directory.
- Keep scratch files out of the deliverable; delete them when you are done.
- Your own claims are not used for acceptance: an independent verifier runs hidden tests after you finish.
- When done, reply with a short summary of what you changed.
{project_rules}"""

FEEDBACK = """An independent verifier ran the hidden tests on the current workspace. Failing tests ({n} of {total}):
{items}
"""

MEMORY = """Memory store {store} (lessons curated from earlier milestones of this project; SPEC.md wins on any conflict):
{text}
"""

DREAM = """You are running a memory **dream**: an asynchronous curation job over a memory store and past sessions.

Your working directory is `{ws}`. It holds:
- `input_store/`  the current memory store ({n_in} files). Read it; never change it.
- `sessions/`     {n_sess} past sessions: transcripts of a coding agent building milestones {ms} of {context}
                  from a specification, each with the independent verifier's verdict after that attempt.
- `output_store/` starts as an exact copy of the input store. This is the ONLY place you may write.

Do this:
1. Read every file in input_store/ and every session in sessions/.
2. Synthesize the output store: merge duplicates, replace stale or contradicted entries with the latest value,
   and surface new insights mined from the sessions (patterns across sessions are worth more than single events).
3. Write the result into `{ws}/output_store/` as Markdown files (one topic per file, for example `codebase.md`,
   `pitfalls.md`, `workflow.md`). At most {max_files} files; aim for about {target_chars} characters in total.

Steering instructions from the operator:
{instructions}

Rules: write only inside `{ws}/output_store/`; do not run commands; do not invent facts the sessions do not support;
never tell the agent to edit the specification or to look outside its working directory.
When done, reply with one line summarising the store.
"""

SPEC_CHECK = """You are auditing a memory store that coding agents will read while building {context}, specified in SPEC.md.
The store is in the folder store/. SPEC.md is the only authority.

Read SPEC.md and every file in store/. List every statement in the store that CONTRADICTS SPEC.md: the statement says
something that SPEC.md explicitly rules out or defines differently (a different value, order, name, key, rule or event).
Do not list advice, workflow tips, or statements about things SPEC.md does not address.

Answer with JSON only, no prose, in this exact shape:
{{"contradictions": [{{"file": "...", "store_quote": "...", "spec_quote": "...", "why": "..."}}]}}
If there are none, answer {{"contradictions": []}}."""


def feedback_lines(failing: list[dict], total: int, max_items: int) -> str:
    items = []
    for f in failing[:max_items]:
        head = f"- {f['id']} ({f['milestone'] or 'unmapped'}{', REGRESSION: passed before' if f.get('regression') else ''}): {f['message']}"
        details = "\n".join("    " + l for l in (f.get("details") or "").splitlines() if l.strip())
        items.append(head + ("\n    Details from the test run:\n" + details if details else ""))
    if len(failing) > max_items:
        items.append(f"- … and {len(failing) - max_items} more failing tests")
    return FEEDBACK.format(n=len(failing), total=total, items="\n".join(items))


def build(cfg, ms, scope: list[str], strategy: str, feedback: list[dict], total: int, focus: list[str],
          memory: tuple[str, str] | None) -> str:
    earlier = ", ".join(x for x in scope if x != ms.id) or "none"
    criteria = "\n".join(ms.criteria) or ms.body
    if strategy == "repair":
        parts = [REPAIR.format(context=cfg["context"], m=ms.id, title=ms.title, focus=", ".join(focus) or "the tests below")]
    else:
        parts = [BUILD.format(context=cfg["context"], m=ms.id, title=ms.title, earlier=earlier, criteria=criteria)]
    if feedback:
        parts.append(feedback_lines(feedback, total, cfg["progress"]["max_feedback_items"]))
    project_rules = "".join(f"- {r}\n" for r in cfg["agent"]["rules"])
    parts.append(RULES.format(project_rules=project_rules))
    if memory:
        parts.append(MEMORY.format(store=memory[0], text=memory[1]))
    return "\n".join(parts)
