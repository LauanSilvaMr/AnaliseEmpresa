"""Exercise the deployment-independent Python client against the local ADTIS receiver."""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "integrations" / "adtis-child"))
from pai_client import PaiClient

client = PaiClient(
    os.environ["TEST_CHILD_ORIGIN"],
    os.environ["TEST_CHILD_INSTANCE"],
    os.environ["TEST_CHILD_KEY_ID"],
    os.environ["TEST_CHILD_API_KEY"],
    os.environ["TEST_CHILD_HMAC_SECRET"],
)
packet = json.load(sys.stdin)
result = client.send("PUT", "/v1/formularios/" + packet["form_versao"], packet, "python-catalog")
print(json.dumps(result))
