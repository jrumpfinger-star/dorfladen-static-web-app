# Feature-Flags nach Umgebung trennen — Tasks

Spec: [spec.md](./spec.md) · Plan: [plan.md](./plan.md)

## Implementation

- [x] T01 Request-Host serverseitig einer Umgebung zuordnen; bekannte TEST-Hosts
  erkennen, unbekannte Hosts als Live behandeln. (TC-F1-01..03)
- [x] T02 GET-Antworten normalisieren: Dev-Eintrag bevorzugen, bis zur ersten
  Dev-Speicherung auf Live-Flags zurückfallen und internen Schlüssel aus
  normalen sowie `full=true`-Antworten ausblenden. (TC-F2-02, TC-F2-04,
  TC-F2-06, TC-F3-01)
- [x] T03 POST `feature_flags` in Dev/TEST auf `feature_flags_dev` umleiten;
  Live-POSTs und andere CMS-Schlüssel unverändert behandeln. (TC-F2-01,
  TC-F2-03, TC-F2-05)
- [x] T04 Route-Tests mit gemocktem Dataverse ergänzen: Hostauflösung,
  Lese-Fallback, getrennte Speicherung und Fehlerpfad. (TC-F1-*, TC-F2-*,
  TC-F3-*)

## Validation and rollout

- [x] T05 Gezielte Python-Tests und relevante Playwright-Tests ausführen;
  sicherstellen, dass kein echter Dataverse-Aufruf stattfindet. (alle TC)
- [x] T06 Diff und Dev-Arbeitsbaum prüfen; keine fremden/untracked Dateien
  aufnehmen. Kein Live-Deployment. (Acceptance)
- [x] T07 Änderungen nach ausdrücklicher Freigabe nach `origin/dev` pushen und
  das TEST-Deployment verifizieren (Workflow `51132672621`). (Acceptance)
- [x] T08 Nach gesonderter Freigabe nach `main` mergen, Live-Workflow
  (`51133258972`) und ausgelieferte API-/Seitenressourcen verifizieren.
  Keine Dataverse-Migration. (Acceptance)

## Traceability

| Task | Requirements | Test cases |
| --- | --- | --- |
| T01 | F1 | TC-F1-01..03 |
| T02 | F2, F3 | TC-F2-02, TC-F2-04, TC-F2-06, TC-F3-01 |
| T03 | F2 | TC-F2-01, TC-F2-03, TC-F2-05 |
| T04 | F1, F2, F3 | TC-F1-*, TC-F2-*, TC-F3-* |
| T05 | Acceptance | all |
| T06 | Acceptance | all |
| T07 | Acceptance | Dev/TEST-only rollout |
| T08 | Acceptance | Live rollout after explicit approval |
