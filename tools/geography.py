"""Build the offline place index from public GeoNames dumps in .private/ (CC BY 4.0)."""
from pathlib import Path
import re
import zipfile

def records(dataset):
    with zipfile.ZipFile(Path(".private") / (dataset + ".zip")) as z:
        for line in z.open(dataset + ".txt"):
            yield line.decode().rstrip("\n").split("\t")

def variants(row):
    return [s for s in row[3].split(",") if re.fullmatch(r"[А-ЯЁ][а-яА-ЯёЁ -]{1,60}", s)]

regions = {}
locations = {}
for dataset in ["RU", "BY", "KZ", "LT", "cities15000"]:
    for r in records(dataset):
        if r[7] == "ADM1":
            region = next((s for s in variants(r) if re.search(r"ская область|кий край", s, re.I)), "")
            if region:
                regions[r[8], r[10]] = region.split()[0].lower()
        if r[6] != "P" or r[0] in locations:
            continue
        if int(r[14]) < (100000 if dataset == "cities15000" else 500) and r[7] != "PPLC":
            continue
        names = variants(r)
        if dataset == "cities15000":
            names.append(r[1])
        if names:
            locations[r[0]] = (r[8],r[10],r[4],r[5],"|".join(dict.fromkeys(names)))

with Path("src/localities.tsv").open("w",encoding="utf-8",newline="\n") as out:
    for country,region,lat,lon,names in locations.values():
        print(country,regions.get((country,region),""),lat,lon,names,sep="\t",file=out)
print(len(locations), "localities")
