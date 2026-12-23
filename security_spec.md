# EPROD — Engineering Progress Drawing Security Specification

## Separation from Legacy Collections
All EPROD data is strictly isolated under dedicated `bei_*` paths:
- `/bei_credentials/{code}`
- `/bei_workspaces/{workspaceId}`
- `/bei_workspaces/{workspaceId}/projects/{projectId}`
- `/bei_workspaces/{workspaceId}/projectPhotos/{photoId}`

## Access Model (11 License Slots)
6-digit numeric license PINs stored under `/bei_credentials/{code}` and mapped inside `/bei_workspaces/{workspaceId}`:
- **Manager (Read-Only)**: `managerCode` (`111111`) — read-only Monitoring & Dashboard access; forbidden from mutating projects, photos, or credentials.
- **NPD** (`npdCode`, default `222222`) — creates/edits open projects and monitors all records.
- **ENG Production** (6 isolated section licenses):
  - `prodJointDrawingCode` (`201111`) → `Joint Drawing`
  - `prodHousingDrawingCode` (`202222`) → `Housing Drawing`
  - `prodLayoutJigCode` (`203333`) → `Layout Jig`
  - `prodJsAccCode` (`204444`) → `J/S Acc`
  - `prodDrawingVisualCode` (`205555`) → `Drawing Visual`
  - `prodJsFinishingCode` (`206666`) → `J/S Finishing`
- **ENG Breakdown**: `engBreakdownCode` (`333333`) — monitors all items, edits Breakdown Plan/Act dates, closes breakdown (`close_breakdown`).
- **ENG Marketing**: `engMarketingCode` (`444444`) — views `close_breakdown` & `close` items and closes to total `close` (`Sent to BEI MKT`).
- **Admin**: `adminCode` (`999999`) — manages 6-digit license PINs and PIC/holder `displayName`s across all 11 license slots; forbidden from mutating engineering project progress.

## Security Rules Guarantees
1. **Default-Deny Safety Net**: All unmatched paths are denied.
2. **Strict Schema Enforcement**: `hasAll`, `hasOnly`, type checks, string length bounds, numeric range bounds, `toSet().size() == 11` PIN uniqueness, and `request.time` timestamp validation on every create/update.
3. **Manager Read-Only Enforcement**: Manager PIN (`managerCode`) has zero create/update/delete permissions on projects, photos, credentials, or workspace settings.
4. **Admin Credential Integrity**: Only writes accompanied by `updatedByCode == existing.adminCode` (in an atomic workspace + credential batch) can rotate PINs or update `accountNames`/`displayName`. Credential `list` remains `false` to prevent PIN enumeration.
5. **Section-License Isolation**: Each ENG Production PIN can mutate **only its own key** inside `engProdSections` via `diff().affectedKeys().hasOnly([sectionKey])`, and only on `RFP` projects that are not yet closed.
6. **Breakdown & Marketing Gates**: `RFP` breakdown closure requires all 6 ENG Production sections closed; Marketing closure requires `close_breakdown` status.
7. **Immutable Closed Records & Photos**: Once a project reaches `close` (total close), updates and deletes are denied. Uploaded photos in `projectPhotos` are immutable and capped at `260,000` characters.
