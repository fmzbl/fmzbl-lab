"""Rebuild the inputs from official XLSX files. Requires Python and openpyxl."""
from pathlib import Path
from urllib.request import urlopen
from io import BytesIO
import csv
import sys
import openpyxl

base='https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/'
def sheets(name):
    data=Path(sys.argv[1],name).read_bytes() if len(sys.argv)>1 else urlopen(base+name,timeout=60).read()
    return list(openpyxl.load_workbook(BytesIO(data),data_only=True).active.values)
states=[r[:3] for r in sheets('apportionment-2020-table01.xlsx')[4:54]]
order=sheets('2020PriorityValues.xlsx')[4:]
assert len(set(s for s,p,n in states))==50 and sum(n for s,p,n in states)==435
assert [rank for s,rank,n,value in order]==list(range(51,446))
def write(name,header,rows):
    with open('seats/'+name,'w',newline='') as f:
        writer=csv.writer(f,lineterminator='\n')
        writer.writerow(header)
        writer.writerows(rows)
write('states.csv',['state','population','seats'],states)
write('priorities.csv',['rank','state','seat'],[(rank,s,n) for s,rank,n,value in order])
p=Path('seats/last-seat.cedr')
body=p.read_text().split('; Census Table 1')[0]
p.write_text(body+'; Census Table 1, alphabetical order. Only the population column enters the calculation.\n'+
    "(define populations '(\n"+''.join(f'  {pop} ; {s}\n' for s,pop,n in states)+'))\n(report populations)\n')
