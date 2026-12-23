@echo off
echo ======================================================================
echo Stopping UGC Compliance Platform Services...
echo ======================================================================

echo Stopping microservices running on ports:
echo 8761, 8090, 8086, 8081, 8082, 8083, 8084, 8085, 8087, 8088, 5000, 5173

for %%P in (8761 8090 8086 8081 8082 8083 8084 8085 8087 8088 5000 5173) do (
    for /f "tokens=5" %%a in ('netstat -aon ^| findstr /r ":%%P\>.*LISTENING"') do (
        if not "%%a"=="0" (
            echo Killing process on port %%P ^(PID %%a^)...
            taskkill /F /PID %%a >nul 2>&1
        )
    )
)

echo Services stopped successfully.
pause
