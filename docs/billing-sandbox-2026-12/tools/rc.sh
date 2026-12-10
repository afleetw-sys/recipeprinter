#!/bin/bash
# usage: rc.sh METHOD PATH [json-body]  -- staging RevenueCat v2 only
K=$(gcloud secrets versions access latest --secret=RECIPEPRINTER_REVENUECAT_V2_KEY --project recipeprinter-staging 2>/dev/null)
P=projb7df5ddb
if [ -n "$3" ]; then
curl -s -X "$1" "https://api.revenuecat.com/v2/projects/$P$2" -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d "$3"
else
curl -s -X "$1" "https://api.revenuecat.com/v2/projects/$P$2" -H "Authorization: Bearer $K"
fi
