"""Shared golden-vector harness used by the reference and firmware test suites."""

import glob
import json
import os

VECTOR_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "vectors")


def load_vectors():
    paths = sorted(glob.glob(os.path.join(VECTOR_DIR, "[0-9][0-9]-*.json")))
    vectors = []
    for p in paths:
        with open(p) as f:
            vectors.append(json.load(f))
    return vectors


def check_vector(module, vector):
    """Run ``vector`` through ``module.run_trace`` and return a list of diffs."""
    _, states, actions, events = module.run_trace(vector["samples"], vector["config"])
    exp = vector["expect"]
    diffs = []
    if states != exp["states"]:
        diffs.append(("states", exp["states"], states))
    if actions != exp["actions"]:
        diffs.append(("actions", exp["actions"], actions))
    if events != exp["events"]:
        diffs.append(("events", exp["events"], events))
    return diffs
