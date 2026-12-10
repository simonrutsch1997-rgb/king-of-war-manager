# Activity monitoring

The existing report route `#/reports/inactive` remains compatible. The report reads the saved shared clan rules and uses the existing activity assessment and member value model, without introducing additional thresholds or changing any score weights. The seven-day inactivity signal is independent of the clan rule status and requires continuous observation. Donation totals are observed counter changes, not exact lifetime totals; missing readings are not zero. Daily changes across gaps are not plotted.

The current table is filterable, sortable and exportable. Donations are normalized by observed elapsed days and compared with the mean of the per-member daily rates. Clan value retains its own evaluation period and preliminary coverage marker.

Shared administrators additionally see the daily status/score history and can record warnings, notes and dated absences. These records do not change the underlying rules or score. Warnings are retained; notes and absences can be removed. The worker authorizes all history/notes operations independently of the frontend; writes require the existing CSRF protection.

The hourly production collector attempts the daily snapshot once the current day's roster has been collected. It uses cached observations and the existing scoring/rule models, not additional upstream calls. Snapshots are retained for 365 days, with the most recent 90 available in the report. Historical data is not backfilled or invented; the first history appears after a successful collection following deployment. Preview does not run the production collector.
