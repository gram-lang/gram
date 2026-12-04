---
"@gram-lang/scheduler": patch
---

**Scheduler**: An instant written with `Z` or an offset (`gram plan --now`, the `now` of the run sheet) is now read as strict ISO 8601, like a local date and time already was:
  - A day the month does not have (`2026-02-30T10:00Z`) and `24:00` are refused instead of rolling over to the next day.
  - An incomplete date (`2026-10-11Z`, `2026Z`) is refused instead of being read as midnight UTC.
  - Formats that only the JavaScript engine knew (`1/2/2026 10:00 +0100`, `Sun Oct 11 2026 11:00 GMT+0200`, `2026/10/11 11:00Z`) are refused.
  - `T` or a space, optional seconds and fraction, `Z`, `+02:00` and `+0200` are still accepted.
