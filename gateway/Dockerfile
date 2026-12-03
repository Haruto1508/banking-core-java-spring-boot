# ====================================================================
# Core Banking Edge API Gateway (Spring Cloud Gateway) - Dockerfile
# ====================================================================
FROM gradle:8.10.2-jdk21 AS builder
WORKDIR /workspace

COPY settings.gradle build.gradle ./
COPY src ./src

RUN gradle bootJar -x test --no-daemon \
    && find build/libs -name "*.jar" ! -name "*-plain.jar" -exec cp {} /tmp/gateway.jar \;

FROM eclipse-temurin:21-jre
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /tmp/gateway.jar app.jar

EXPOSE 8081
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
