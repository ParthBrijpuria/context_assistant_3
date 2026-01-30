
import sys
import os
import time

# Add brain directory to path to import indexer
sys.path.append(os.path.join(os.getcwd(), 'brain'))

import indexer

# Mock Registry with different file types
indexer.FILE_REGISTRY = {
    '1': {'path': 'c:/project/app.js', 'category': 'code', 'size': 100, 'binary': False},
    '2': {'path': 'c:/project/style.css', 'category': 'web', 'size': 50, 'binary': False},
    '3': {'path': 'c:/project/config.json', 'category': 'config', 'size': 10, 'binary': False},
    '4': {'path': 'c:/project/logo.png', 'category': 'asset', 'size': 200, 'binary': True},
    '5': {'path': 'c:/project/README.md', 'category': 'doc', 'size': 20, 'binary': False}
}

print("--- Testing Workspace Stats ---")
stats = indexer.run_workspace_stats()
print(stats['answer'])

print("\n--- Testing Category Query (config) ---")
cat = indexer.run_category_query("config files")
print(cat['answer'])

print("\n--- Testing Category Query (code) ---")
code = indexer.run_category_query("code")
print(code['answer'])
