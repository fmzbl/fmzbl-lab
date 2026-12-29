# The last seat

How the 435 seats of the United States House of Representatives would change
if populations shifted. The model follows the Huntington-Hill method that
Congress uses: a state's priority is its population divided by
`seat * (seat - 1)`, squared, and the 385 seats after the first one in 2020
go in order of that priority.

## Files

| File | Purpose |
| --- | --- |
| `last-seat.cedr` | The program: computes all seat counts, ranks 51-445, the extra population each state needs for its next seat, and the New York / Minnesota tie thresholds. Run with `cedr --safe seats/last-seat.cedr`. |
| `model.mjs` | Reference checks: reads the CSV tables, verifies the program output, computes the boundary between New York and Minnesota. |
| `states.csv` | Census 2020 Table 1: state, population, seats (alphabetical). |
| `priorities.csv` | Census 2020 priority values for ranks 51-445: rank, state, seat. |
| `README.md` | This file. |

## Rebuild the data

`tools/seat-data.py` rebuilds `states.csv`, `priorities.csv` and the embedded
population table in `last-seat.cedr` from the official Census XLSX files
(apportionment-2020-table01.xlsx and 2020PriorityValues.xlsx). It needs Python
with `openpyxl` and network access to `www2.census.gov`.

## Verify

`node tools/check-seats.mjs` from the site root verifies the program output
against the tables and checks the tie thresholds. The same check runs in CI.
