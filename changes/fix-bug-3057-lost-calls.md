### Fixed

- **`meetings sync` keeps the calls of a `Master.csv` without `uniqueid`.** With Asterisk's default columns
  (`loguniqueid` off) the sync saved every call and then marked it deleted, so `meetings list` was empty while the
  answer named the calls as synced. To bring them back, run once `meetings sync --since-time <the first day you
  need>`.
- **A sync no longer cuts a transferred call.** When the sync's window began between two legs of a call, the stored
  call was replaced by its last legs: a later start, a shorter talk and only the last employee. The sync now also
  reads the records of the six hours before its window, for the calls that go on into it. A call cut earlier is
  repaired by `meetings sync --since-time <a time before that call>`.
- **A call over the end of summer time is saved.** Its end reads as earlier than its start, and the sync refused it
  with "Meeting ends before it starts". Its length now comes from the CDR's `duration`.
