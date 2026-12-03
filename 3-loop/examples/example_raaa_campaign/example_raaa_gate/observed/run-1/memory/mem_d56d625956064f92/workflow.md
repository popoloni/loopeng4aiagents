# Workflow that worked

- Start by reading SPEC.md and README.md in the working directory. Do not edit SPEC.md or README.md.
- Implement the milestone's module first, then check acceptance criteria with a single inline `python3 -c` check run (no scratch files).
- Each acceptance criterion gets its own assertion. Cover the key cases:
  - an ineligible route is never chosen, even with higher net;
  - the boundary `bound == ceiling` is eligible;
  - a missing `bound` is ineligible with a reason;
  - ties resolve by lower cost, then name;
  - no eligible route gives `chosen` None.
- Verify output types (`net` floats) and that inputs are not mutated.
- After checks pass, remove generated `__pycache__` directories and report what changed, noting that SPEC.md was not touched.
- The M1 attempt finished in 11 turns and passed the verifier 8/8. Keep to this short loop for later milestones.
