---
"@gram-lang/scheduler": minor
---

**Deprecated**
  - Scheduler: the `scheduleALAP` export, which writes on the schedules it is given, is removed in 2.0.0. Call `layout()`, which runs the same backward pass on schedules of its own and never modifies the task graph it is given.
