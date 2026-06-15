# Falcon API Mimic (Mock)

This project includes a **public, Basic-Auth protected** mock surface that mimics the Falcon integrations described in:

- `FS_FPS-7872_FALCON_FFP_VinList_v0.2.pdf` (VinList + VinFile synchronous XML APIs)
- `FS_FPS-4253_FALCON_FFP_Interfacev0.2.pdf` (FieldFixPortal CSV batch via SFTP)

These endpoints return **sample data** for local development while keeping **format + validation behavior** aligned to older XML/CSV contracts.

For the **production JSON APIs** (`fieldFixSubmission`, `fieldFixVinAssociation`), see [falcon-api.md](./falcon-api.md). Dashboard metrics still use **file-sharing CSV** tables, not those JSON endpoints.

## Authentication

HTTP Basic Auth (per VINList doc):

- Username: `FFP`
- Password: `tavant`

Override via env vars:

- `FALCON_MOCK_USERNAME`
- `FALCON_MOCK_PASSWORD`

## Endpoints

### 1) VinList (XML → XML)

- **POST** `/falcon/ffp/vin-list`
- **Consumes**: `application/xml` / `text/xml`
- **Produces**: `application/xml`

Required fields (validated per PDF):

- `ApplicationArea/Sender/Task`
- `ApplicationArea/Sender/LogicalId`
- `ApplicationArea/Sender/ReferenceId`
- `ApplicationArea/InterfaceNumber`
- `ApplicationArea/CreationDateTime`
- `DataArea/VinListRequest/Wsccode`
- `DataArea/VinListRequest/VIN` (list)

Example request:

```xml
<VinListRequest>
  <ApplicationArea>
    <Sender>
      <Task>FALCON</Task>
      <LogicalId>FFP</LogicalId>
      <ReferenceId>REQ-123</ReferenceId>
    </Sender>
    <InterfaceNumber>FALCON-FFP-VinList</InterfaceNumber>
    <CreationDateTime>2026-04-22T00:00:00Z</CreationDateTime>
  </ApplicationArea>
  <DataArea>
    <VinListRequest>
      <Wsccode>R10571</Wsccode>
      <VIN>MEC2412BBGP027174</VIN>
      <VIN>JL6BNK1A6HK001982</VIN>
    </VinListRequest>
  </DataArea>
</VinListRequest>
```

### 2) VinFile (XML → XML, plus file generation semantics)

- **POST** `/falcon/ffp/vin-file`
- **Produces**: `application/xml`

The mock returns an XML response with `FilePath` and `FileName`, and exposes the generated file via HTTP (see below).

### 3) Generated VIN file (CSV download)

- **GET** `/falcon/grp10/FFP/VinList/:wsccode.csv`
- Returns a `text/csv; charset=utf-8` response.

### 4) FieldFixPortal batch CSV (SFTP mimic)

- **GET** `/falcon/grp10/FFP/field-fix-portal-file?date=YYYYMMDD&n=1`
- Returns `FieldFixPortal_YYYYMMDD_N.csv` with contract columns:
  - `DistributorCode`
  - `DistributorName`
  - `VIN`
  - `FieldFixCode`
  - `ClaimNumber`
  - `OverallClaimStatus` (`ACCEPTED`/`PENDING`/`REJECTED`)

## Curl examples

```bash
curl -u FFP:tavant \
  -H 'Content-Type: application/xml' \
  --data-binary @VinListRequest.xml \
  http://localhost:3001/falcon/ffp/vin-list
```

```bash
curl -u FFP:tavant \
  -O -J \
  'http://localhost:3001/falcon/grp10/FFP/field-fix-portal-file?date=20260422&n=1'
```

