import os, pathlib, sys
import pytest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from app import config

BACKUP = os.getenv("BACKUP_PATH") or str(pathlib.Path(__file__).resolve().parents[1] / "data" / "its_se.backup")


@pytest.fixture(scope="session")
def net():
    if not os.path.exists(BACKUP):
        pytest.skip("its_se.backup not found (set BACKUP_PATH or put it in data/)")
    config.BACKUP_PATH = BACKUP
    from app.data_source import load_network
    return load_network()


@pytest.fixture(scope="session")
def client(net):
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c

