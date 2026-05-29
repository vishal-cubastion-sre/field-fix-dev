import pandas as pd
import json
import sys

file_path = "/Users/mayanksharma/Documents/GitHub/field-fix-portal-dev/backend/sample_excel/Sample_VIN_List_Demo.xlsx"
try:
    df = pd.read_excel(file_path)
    # Convert dates to string for JSON serialization
    for col in df.select_dtypes(include=['datetime']):
        df[col] = df[col].dt.strftime('%d/%m/%Y')
    
    data = df.head(10).to_dict(orient='records')
    print(json.dumps(data, indent=2))
except Exception as e:
    print(f"Error: {e}", file=sys.stderr)
