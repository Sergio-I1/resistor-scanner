"""Sets up OhmSnap in App Store Connect through Apple's API: page text, screenshots, age rating, price (free) and the $1.99 Plus unlock.
Runs in GitHub Actions with the same key as the iPhone build. Never prints the key. It only submits for review when run with steps=submit."""
import os, sys, time, hashlib, glob, jwt, requests, re, textwrap

_b = re.sub(r"[^A-Za-z0-9+/=]", "", re.sub(r"-----(BEGIN|END)[^-]*-----", "", os.environ["P8"]))
KEY = "-----BEGIN PRIVATE KEY-----\n" + "\n".join(textwrap.wrap(_b, 64)) + "\n-----END PRIVATE KEY-----\n"
KID, ISS = os.environ["KID"].strip(), os.environ["ISS"].strip()
BUNDLE, PRODUCT = "io.github.sergioi1.ohmsnap", "io.github.sergioi1.ohmsnap.plus"
PRICE = os.environ.get("PRICE") or "1.99"
VERSION = os.environ.get("VERSION") or "1.1"
SITE = "https://sergio-i1.github.io/ohmsnap/"
NAME = os.environ.get("APPNAME") or "OhmSnap: Resistor Scanner"
API = "https://api.appstoreconnect.apple.com"
HERE = os.path.dirname(os.path.abspath(__file__))
ONLY = set(filter(None, os.environ.get("STEPS", "").replace(" ", "").split(",")))   # empty = every step
FAILED = []

def token():
    now = int(time.time())
    return jwt.encode({"iss": ISS, "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"}, KEY, algorithm="ES256", headers={"kid": KID, "typ": "JWT"})
S = requests.Session()
def call(method, path, body=None, ok=(200, 201, 204)):
    r = S.request(method, path if path.startswith("http") else API + path, json=body, headers={"Authorization": "Bearer " + token()})
    if r.status_code not in ok:
        print(f"  ! {method} {path.split('?')[0]} -> {r.status_code}: {r.text[:900]}"); FAILED.append(path.split("?")[0])
        return None
    return r.json() if r.content else {}
def step(name):
    def deco(f):
        if ONLY and name not in ONLY: return f
        print(f"\n== {name}")
        try: f()
        except Exception as e: print(f"  ! {name} failed: {e!r}"); FAILED.append(name)
        return f
    return deco


@step("bundle")
def _():
    if call("GET", f"/v1/bundleIds?filter[identifier]={BUNDLE}&limit=5")["data"]: return print("   already registered")
    r = call("POST", "/v1/bundleIds", {"data": {"type": "bundleIds", "attributes": {"identifier": BUNDLE, "name": "OhmSnap", "platform": "IOS"}}})
    print("   registered" if r else "   failed")

found = call("GET", f"/v1/apps?filter[bundleId]={BUNDLE}")["data"]
if not found:
    print("\nNo app in App Store Connect uses this ID yet. Make it there (Apps, +, New App), then run this again.")
    sys.exit(0 if ONLY == {"bundle"} else 1)
app = found[0]; APP = app["id"]; print("app", APP, app["attributes"]["name"])
if "newversion" in ONLY:
    # Starts the next version (only once the one before it is on the store). Only runs when asked for by name.
    print("\n== newversion")
    have = call("GET", f"/v1/apps/{APP}/appStoreVersions?filter[platform]=IOS")["data"]
    for v in have: print("  ", v["attributes"]["versionString"], v["attributes"]["appStoreState"])
    if any(v["attributes"]["versionString"] == VERSION for v in have): print("   already there")
    else:
        r = call("POST", "/v1/appStoreVersions", {"data": {"type": "appStoreVersions", "attributes": {"platform": "IOS", "versionString": VERSION, "releaseType": "AFTER_APPROVAL"}, "relationships": {"app": {"data": {"type": "apps", "id": APP}}}}})
        print("   made version", VERSION if r else "FAILED")
infos = call("GET", f"/v1/apps/{APP}/appInfos")["data"]
info = next((i for i in infos if i["attributes"].get("appStoreState") in ("PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED") or i["attributes"].get("state") in ("PREPARE_FOR_SUBMISSION",)), infos[0])
INFO = info["id"]
vers = call("GET", f"/v1/apps/{APP}/appStoreVersions?filter[platform]=IOS")["data"]
for v in vers: print("  ", v["attributes"]["versionString"], v["attributes"]["appStoreState"])
ver = next((v for v in vers if v["attributes"]["appStoreState"] in ("PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED")), vers[0])
VER = ver["id"]; print("version", ver["attributes"]["versionString"], ver["attributes"]["appStoreState"])

DESC = open(os.path.join(HERE, "description.txt")).read().strip()
NOTES = open(os.path.join(HERE, "review-notes.txt")).read().strip()
NEWS = open(os.path.join(HERE, "whats-new.txt")).read().strip()

@step("names")
def _():
    for loc in call("GET", f"/v1/appInfos/{INFO}/appInfoLocalizations")["data"]:
        r = call("PATCH", f"/v1/appInfoLocalizations/{loc['id']}", {"data": {"type": "appInfoLocalizations", "id": loc["id"], "attributes": {
            "name": NAME, "subtitle": "Read color bands by camera", "privacyPolicyUrl": SITE + "privacy.html"}}})
        print("  ", loc["attributes"]["locale"], "ok" if r else "failed")

@step("category")
def _():
    r = call("PATCH", f"/v1/appInfos/{INFO}", {"data": {"type": "appInfos", "id": INFO, "relationships": {
        "primaryCategory": {"data": {"type": "appCategories", "id": "UTILITIES"}},
        "secondaryCategory": {"data": {"type": "appCategories", "id": "EDUCATION"}}}}})
    print("  ", "ok" if r else "failed")

YES = set()   # nothing in the age questions applies: no chat, no ads, no web browsing
BOOL_Q = {"advertising", "ageAssurance", "datingAndRelationships", "gambling", "healthOrWellnessTopics", "lootBox", "messagingAndChat", "parentalControls",
          "sharedLocation", "socialMedia", "socialMediaAgeRestricted", "unrestrictedWebAccess", "userGeneratedContent"}
@step("agerating")
def _():
    d = call("GET", f"/v1/appInfos/{INFO}/ageRatingDeclaration")["data"]
    skip = {"kidsAgeBand", "ageRatingOverride", "ageRatingOverrideV2", "koreaAgeRatingOverride", "developerAgeRatingInfoUrl", "gracRatingClassificationNumber"}
    want = {k: (k in YES) if k in BOOL_Q else "NONE" for k in d["attributes"] if k not in skip}   # all answered at once, as Apple requires
    r = call("PATCH", f"/v1/ageRatingDeclarations/{d['id']}", {"data": {"type": "ageRatingDeclarations", "id": d["id"], "attributes": want}})
    print("   yes:", sorted(k for k, v in want.items() if v is True)); print("  ", "ok" if r else "failed")

@step("text")
def _():
    for loc in call("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations")["data"]:
        r = call("PATCH", f"/v1/appStoreVersionLocalizations/{loc['id']}", {"data": {"type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": {
            "description": DESC,
            "keywords": "ohm,color code,band,calculator,electronics,resistance,circuit,arduino,decoder,tolerance,reader",
            "promotionalText": "Point the camera at a resistor and read its value. Free, no ads, no account, works offline.",
            "supportUrl": SITE, "marketingUrl": SITE, **({"whatsNew": NEWS} if ver["attributes"]["versionString"] != "1.0" else {})}}})
        print("  ", loc["attributes"]["locale"], "ok" if r else "failed")
    r = call("PATCH", f"/v1/appStoreVersions/{VER}", {"data": {"type": "appStoreVersions", "id": VER, "attributes": {"copyright": "2026 Sergio Ibarra", "releaseType": "AFTER_APPROVAL"}}})
    print("   copyright", "ok" if r else "failed")
    r = call("PATCH", f"/v1/apps/{APP}", {"data": {"type": "apps", "id": APP, "attributes": {"contentRightsDeclaration": "DOES_NOT_USE_THIRD_PARTY_CONTENT"}}})
    print("   content rights", "ok" if r else "failed")

@step("build")
def _():
    want = os.environ.get("BUILD", "").strip()
    bs = call("GET", f"/v1/builds?filter[app]={APP}&sort=-uploadedDate&limit=10")["data"]
    for b in bs: print("   build", b["attributes"]["version"], b["attributes"]["processingState"])
    pick = next((b for b in bs if b["attributes"]["processingState"] == "VALID" and (not want or b["attributes"]["version"] == want)), None)
    if not pick: return print("   no ready build found")
    r = call("PATCH", f"/v1/appStoreVersions/{VER}/relationships/build", {"data": {"type": "builds", "id": pick["id"]}})
    print("   picked build", pick["attributes"]["version"], "ok" if r is not None else "failed")

@step("screenshots")
def _():
    files = sorted(glob.glob(os.path.join(HERE, "shots", "*.png")))
    for loc in call("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations")["data"]:
        sets = call("GET", f"/v1/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")["data"]
        st = next((x for x in sets if x["attributes"]["screenshotDisplayType"] == "APP_IPHONE_67"), None)
        if not st:
            st = call("POST", "/v1/appScreenshotSets", {"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": "APP_IPHONE_67"},
                "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc["id"]}}}}})["data"]
        for old in call("GET", f"/v1/appScreenshotSets/{st['id']}/appScreenshots")["data"]:
            call("DELETE", f"/v1/appScreenshots/{old['id']}")
        for f in files:
            blob = open(f, "rb").read()
            sh = call("POST", "/v1/appScreenshots", {"data": {"type": "appScreenshots", "attributes": {"fileName": os.path.basename(f), "fileSize": len(blob)},
                "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": st["id"]}}}}})["data"]
            for op in sh["attributes"]["uploadOperations"]:
                part = blob[op["offset"]:op["offset"] + op["length"]]
                requests.request(op["method"], op["url"], data=part, headers={h["name"]: h["value"] for h in op["requestHeaders"]}).raise_for_status()
            r = call("PATCH", f"/v1/appScreenshots/{sh['id']}", {"data": {"type": "appScreenshots", "id": sh["id"], "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(blob).hexdigest()}}})
            print("  ", loc["attributes"]["locale"], os.path.basename(f), "ok" if r else "failed")

@step("price")
def _():
    pts = call("GET", f"/v1/apps/{APP}/appPricePoints?filter[territory]=USA&limit=200")["data"]
    free = next(p for p in pts if float(p["attributes"]["customerPrice"]) == 0)
    r = call("POST", "/v1/appPriceSchedules", {"data": {"type": "appPriceSchedules", "relationships": {
        "app": {"data": {"type": "apps", "id": APP}}, "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
        "manualPrices": {"data": [{"type": "appPrices", "id": "${p0}"}]}}},
        "included": [{"type": "appPrices", "id": "${p0}", "attributes": {"startDate": None}, "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": free["id"]}}}}]})
    print("   free price", "ok" if r else "failed")

EU = "AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE".split()
SKIP = set(EU + ["CHN"])     # EU needs a public trader address; China needs extra filings
@step("availability")
def _():
    terr = []; url = "/v1/territories?limit=200"
    while url:
        j = call("GET", url); terr += [t["id"] for t in j["data"]]; url = j.get("links", {}).get("next")
    data, inc = [], []
    for i, t in enumerate(terr):
        lid = "${t%d}" % i
        data.append({"type": "territoryAvailabilities", "id": lid})
        inc.append({"type": "territoryAvailabilities", "id": lid, "attributes": {"available": t not in SKIP, "releaseDate": None, "preOrderEnabled": False},
                    "relationships": {"territory": {"data": {"type": "territories", "id": t}}}})
    r = call("POST", "/v2/appAvailabilities", {"data": {"type": "appAvailabilities", "attributes": {"availableInNewTerritories": False},
        "relationships": {"app": {"data": {"type": "apps", "id": APP}}, "territoryAvailabilities": {"data": data}}}, "included": inc}, ok=(200, 201, 204, 409))
    print("   territories:", len(terr), "available:", len([t for t in terr if t not in SKIP]), "ok" if r is not None else "failed")

@step("iap")
def _():
    have = call("GET", f"/v1/apps/{APP}/inAppPurchasesV2?limit=50")["data"]
    p = next((x for x in have if x["attributes"]["productId"] == PRODUCT), None)
    if not p:
        p = call("POST", "/v2/inAppPurchases", {"data": {"type": "inAppPurchases", "attributes": {"name": "OhmSnap Plus", "productId": PRODUCT,
            "inAppPurchaseType": "NON_CONSUMABLE", "reviewNote": NOTES}, "relationships": {"app": {"data": {"type": "apps", "id": APP}}}}})["data"]
    PID = p["id"]; print("   item", PID, p["attributes"].get("state"))
    rel = {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": PID}}}
    if not call("GET", f"/v2/inAppPurchases/{PID}/inAppPurchaseLocalizations")["data"]:
        r = call("POST", "/v1/inAppPurchaseLocalizations", {"data": {"type": "inAppPurchaseLocalizations", "attributes": {"locale": "en-US",
            "name": "OhmSnap Plus", "description": "SMD and capacitor codes, plus calculators."}, "relationships": rel}})
        print("   name", "ok" if r else "failed")
    point, url = None, f"/v2/inAppPurchases/{PID}/pricePoints?filter[territory]=USA&limit=200"
    while url and not point:
        j = call("GET", url); point = next((x for x in j["data"] if float(x["attributes"]["customerPrice"]) == float(PRICE)), None); url = j.get("links", {}).get("next")
    r = call("POST", "/v1/inAppPurchasePriceSchedules", {"data": {"type": "inAppPurchasePriceSchedules", "relationships": {
        "inAppPurchase": {"data": {"type": "inAppPurchases", "id": PID}}, "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
        "manualPrices": {"data": [{"type": "inAppPurchasePrices", "id": "${p0}"}]}}},
        "included": [{"type": "inAppPurchasePrices", "id": "${p0}", "attributes": {"startDate": None}, "relationships": {
            "inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": PID}}, "inAppPurchasePricePoint": {"data": {"type": "inAppPurchasePricePoints", "id": point["id"]}}}}]})
    print("   price $" + PRICE, "ok" if r else "failed")
    terr, url = [], "/v1/territories?limit=200"
    while url:
        j = call("GET", url); terr += [t["id"] for t in j["data"]]; url = j.get("links", {}).get("next")
    r = call("POST", "/v1/inAppPurchaseAvailabilities", {"data": {"type": "inAppPurchaseAvailabilities", "attributes": {"availableInNewTerritories": False},
        "relationships": {"inAppPurchase": {"data": {"type": "inAppPurchases", "id": PID}},
                          "availableTerritories": {"data": [{"type": "territories", "id": t} for t in terr if t not in SKIP]}}}})
    print("   countries", "ok" if r else "failed")
    s = requests.get(f"{API}/v2/inAppPurchases/{PID}/appStoreReviewScreenshot", headers={"Authorization": "Bearer " + token()})
    old = s.json().get("data") if s.ok else None
    if old and old["attributes"]["assetDeliveryState"]["state"] != "FAILED": return print("   review picture already there")
    if old: call("DELETE", f"/v1/inAppPurchaseAppStoreReviewScreenshots/{old['id']}")
    blob = open(os.path.join(HERE, "purchase-screen.png"), "rb").read()
    sh = call("POST", "/v1/inAppPurchaseAppStoreReviewScreenshots", {"data": {"type": "inAppPurchaseAppStoreReviewScreenshots",
        "attributes": {"fileName": "purchase-screen.png", "fileSize": len(blob)}, "relationships": rel}})["data"]
    for op in sh["attributes"]["uploadOperations"]:
        requests.request(op["method"], op["url"], data=blob[op["offset"]:op["offset"] + op["length"]], headers={h["name"]: h["value"] for h in op["requestHeaders"]}).raise_for_status()
    r = call("PATCH", f"/v1/inAppPurchaseAppStoreReviewScreenshots/{sh['id']}", {"data": {"type": "inAppPurchaseAppStoreReviewScreenshots", "id": sh["id"],
        "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(blob).hexdigest()}}})
    print("   review picture", "ok" if r else "failed")

@step("review")
def _():
    # Reviewer contact: copied from one of the owner's other listings. Never printed.
    want = ("contactFirstName", "contactLastName", "contactPhone", "contactEmail"); src = {}
    for a in call("GET", "/v1/apps?limit=50")["data"]:
        if a["id"] == APP: continue
        for v in call("GET", f"/v1/apps/{a['id']}/appStoreVersions?limit=5")["data"]:
            r = requests.get(f"{API}/v1/appStoreVersions/{v['id']}/appStoreReviewDetail", headers={"Authorization": "Bearer " + token()})
            d = (r.json().get("data") or {}).get("attributes", {}) if r.ok else {}
            if all(d.get(k) for k in want): src = {k: d[k] for k in want}; break
        if src: break
    if not src: FAILED.append("review contact"); return print("   no contact found to copy")
    attrs = {**src, "demoAccountRequired": False, "notes": NOTES}
    r = requests.get(f"{API}/v1/appStoreVersions/{VER}/appStoreReviewDetail", headers={"Authorization": "Bearer " + token()})
    have = r.json().get("data") if r.ok else None
    if have: ok = call("PATCH", f"/v1/appStoreReviewDetails/{have['id']}", {"data": {"type": "appStoreReviewDetails", "id": have["id"], "attributes": attrs}})
    else: ok = call("POST", "/v1/appStoreReviewDetails", {"data": {"type": "appStoreReviewDetails", "attributes": attrs, "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}})
    print("   contact and notes", "ok" if ok else "failed")

def submit():
    # Sends the version to App Review. Only runs when asked for by name: steps=submit
    subs = call("GET", f"/v1/apps/{APP}/reviewSubmissions?filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&filter[platform]=IOS")["data"]
    sub = subs[0] if subs else call("POST", "/v1/reviewSubmissions", {"data": {"type": "reviewSubmissions", "attributes": {"platform": "IOS"}, "relationships": {"app": {"data": {"type": "apps", "id": APP}}}}})["data"]
    items = call("GET", f"/v1/reviewSubmissions/{sub['id']}/items")["data"]
    if not items:
        r = call("POST", "/v1/reviewSubmissionItems", {"data": {"type": "reviewSubmissionItems", "relationships": {
            "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub["id"]}}, "appStoreVersion": {"data": {"type": "appStoreVersions", "id": VER}}}}})
        if not r: return print("   could not add the version; see the message above")
    for x in call("GET", f"/v1/apps/{APP}/inAppPurchasesV2?limit=10")["data"]:
        st = x["attributes"].get("state"); print("   purchase", x["attributes"]["productId"], st)
        if st in ("READY_TO_SUBMIT", "DEVELOPER_ACTION_NEEDED"):
            ok = call("POST", "/v1/inAppPurchaseSubmissions", {"data": {"type": "inAppPurchaseSubmissions", "relationships": {"inAppPurchaseV2": {"data": {"type": "inAppPurchases", "id": x["id"]}}}}})
            print("   purchase sent with this version" if ok else "   PURCHASE NOT SENT: attach it by hand on the version page (In-App Purchases and Subscriptions), then submit there")
            if not ok: return
        elif st == "MISSING_METADATA": return print("   the purchase is missing something (run steps=iap,status); not submitting")
    r = call("PATCH", f"/v1/reviewSubmissions/{sub['id']}", {"data": {"type": "reviewSubmissions", "id": sub["id"], "attributes": {"submitted": True}}})
    print("   SUBMITTED FOR REVIEW" if r else "   not submitted")
if "submit" in ONLY:
    print("\n== submit")
    try: submit()
    except Exception as e: print("  ! submit failed:", repr(e)); FAILED.append("submit")

@step("status")
def _():
    for b in call("GET", f"/v1/builds?filter[app]={APP}&limit=5&sort=-uploadedDate")["data"]:
        print("   build", b["attributes"]["version"], b["attributes"]["processingState"])
    for x in call("GET", f"/v1/apps/{APP}/inAppPurchasesV2?limit=10")["data"]: print("   purchase", x["attributes"]["productId"], x["attributes"].get("state"))
    for l in call("GET", f"/v1/appStoreVersions/{VER}/appStoreVersionLocalizations")["data"]:
        for ss in call("GET", f"/v1/appStoreVersionLocalizations/{l['id']}/appScreenshotSets")["data"]:
            n = call("GET", f"/v1/appScreenshotSets/{ss['id']}/appScreenshots")["data"]
            print("   pictures", ss["attributes"]["screenshotDisplayType"], [i["attributes"]["assetDeliveryState"]["state"] for i in n])

if FAILED: print("\nNeeds a look:", FAILED); sys.exit(1)
print("\nDone." + ("" if "submit" in ONLY else " Nothing was submitted for review."))
