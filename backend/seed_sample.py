"""Seed backend/sample_recipe.json into the DynamoDB table."""

import json
import os
from decimal import Decimal
from pathlib import Path

import boto3


def main() -> None:
    table_name = os.environ.get("TABLE", "andaaz-recipes")
    region = (
        os.environ.get("AWS_REGION")
        or os.environ.get("AWS_DEFAULT_REGION")
        or "ap-south-1"
    )

    sample_path = Path(__file__).resolve().parent / "sample_recipe.json"
    with sample_path.open("r", encoding="utf-8") as f:
        item = json.load(f, parse_float=Decimal)

    item["recipeId"] = "sample-halwa"

    dynamodb = boto3.resource("dynamodb", region_name=region)
    table = dynamodb.Table(table_name)
    table.put_item(Item=item)

    print(f"Seeded recipeId='{item['recipeId']}' into table '{table_name}' ({region}).")


if __name__ == "__main__":
    main()
