@echo off
echo ======================================================================
echo Starting UGC Compliance Platform Microservices and Frontend Separately
echo ======================================================================

set BASE_DIR=%~dp0

echo [1/12] Starting Discovery Service (Eureka Server - Port 8761)...
start "Discovery Service [8761]" cmd /k "cd /d %BASE_DIR%microservices\discovery-service && title Discovery Service [8761] && java -jar target\discovery-service-1.0.0-SNAPSHOT.jar"

echo Waiting 5 seconds for Eureka Server to initialize...
ping 127.0.0.1 -n 6 >nul

echo [2/12] Starting Auth Service (Port 8086)...
start "Auth Service [8086]" cmd /k "cd /d %BASE_DIR%microservices\auth-service && title Auth Service [8086] && java -jar target\auth-service-1.0.0-SNAPSHOT.jar"

echo [3/12] Starting API Gateway (Port 8090)...
start "API Gateway [8090]" cmd /k "cd /d %BASE_DIR%microservices\api-gateway && title API Gateway [8090] && java -jar target\api-gateway-1.0.0-SNAPSHOT.jar"

echo [4/12] Starting Application Service (Port 8081)...
start "Application Service [8081]" cmd /k "cd /d %BASE_DIR%microservices\application-service && title Application Service [8081] && java -jar target\application-service-1.0.0-SNAPSHOT.jar"

echo [5/12] Starting NLP Service (Port 8082)...
start "NLP Service [8082]" cmd /k "cd /d %BASE_DIR%microservices\nlp-service && title NLP Service [8082] && java -jar target\nlp-service-1.0.0-SNAPSHOT.jar"

echo [6/12] Starting ML Service (Port 8087)...
start "ML Service [8087]" cmd /k "cd /d %BASE_DIR%microservices\ml-service && title ML Service [8087] && java -jar target\ml-service-1.0.0-SNAPSHOT.jar"

echo [7/12] Starting Anomaly Service (Port 8083)...
start "Anomaly Service [8083]" cmd /k "cd /d %BASE_DIR%microservices\anomaly-service && title Anomaly Service [8083] && java -jar target\anomaly-service-1.0.0-SNAPSHOT.jar"

echo [8/12] Starting Analytics Service (Port 8084)...
start "Analytics Service [8084]" cmd /k "cd /d %BASE_DIR%microservices\analytics-service && title Analytics Service [8084] && java -jar target\analytics-service-1.0.0-SNAPSHOT.jar"

echo [9/12] Starting Notification Service (Port 8085)...
start "Notification Service [8085]" cmd /k "cd /d %BASE_DIR%microservices\notification-service && title Notification Service [8085] && java -jar target\notification-service-1.0.0-SNAPSHOT.jar"

echo [10/12] Starting AI Service (Port 8088)...
start "AI Service [8088]" cmd /k "cd /d %BASE_DIR%microservices\ai-service && title AI Service [8088] && java -jar target\ai-service-1.0.0-SNAPSHOT.jar"

echo [11/12] Starting Python AI Service (Port 5000)...
start "Python AI Service [5000]" cmd /k "cd /d %BASE_DIR%microservices\python-ai-service && title Python AI Service [5000] && python app.py"

echo [12/12] Starting React Frontend (Port 5173)...
start "React Frontend [5173]" cmd /k "cd /d %BASE_DIR% && title React Frontend [5173] && npm run dev"

echo ======================================================================
echo All services have been launched in separate windows!
echo Databases: MySQL (Port 3306) and MongoDB (Port 27017) are active.
echo Eureka Dashboard: http://localhost:8761
echo API Gateway:      http://localhost:8090
echo Frontend Portal:  http://localhost:5173
echo ======================================================================
