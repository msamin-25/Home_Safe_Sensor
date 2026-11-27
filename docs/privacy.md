# Privacy, in plain language

The same text is served by the API (`GET /api/privacy`) and shown at `/privacy` in the web app.

- StillHot has **no camera and no microphone**.
- It measures how warm the cooktop is (one infrared reading) and whether there was movement nearby.
- **Raw readings are kept for 7 days**, then deleted (`backend/app/services/retention.py`).
- The timeline keeps **cooking events** ("stove got hot at 5:12 pm") for about 13 months. It never keeps a
  minute-by-minute record of anyone's movements. Presence is never written to the timeline.
- Only people you add to your household can see it. Every API query is scoped to household membership. We never sell data.
- When you mark an alert as a false alarm, we keep that label with the readings around it to make StillHot more
  accurate (labelled data for threshold tuning).
- The person living with StillHot should agree to it. You can record their agreement in the app.
- You can remove a family member (their personal details are cleared) or delete the household at any time.

StillHot is a reminder, not a certified safety device. It does not turn off the stove and cannot guarantee that a
problem will be noticed.

**Demo data:** every person, household and reading in this repository is fictional.
