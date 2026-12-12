@echo off
rem Weekly Fact Snacks sync from The Daily Reader (run by Windows Task Scheduler, Fridays 16:00).
rem Reads the tracker workbook (read-only), rewrites content\snacks.json, and commits it if this folder is a git repo.
cd /d "%~dp0.."
if not exist logs mkdir logs
echo ==== %date% %time% ==== >> logs\sync.log
python scripts\sync_digest.py --commit >> logs\sync.log 2>&1
