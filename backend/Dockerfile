# ====================================================================
# Core Banking System (Spring Boot Modular Monolith) - Dockerfile
# ====================================================================
FROM gradle:8.10.2-jdk21 AS builder
WORKDIR /workspace

COPY settings.gradle build.gradle gradle.properties ./
COPY module-common ./module-common
COPY module-auth ./module-auth
COPY module-customer ./module-customer
COPY module-account ./module-account
COPY module-transaction ./module-transaction
COPY module-ledger ./module-ledger
COPY module-payment ./module-payment
COPY module-notification ./module-notification
COPY module-audit ./module-audit
COPY module-bootstrap ./module-bootstrap

RUN gradle :module-bootstrap:bootJar -x test --no-daemon \
    && find module-bootstrap/build/libs -name "*.jar" ! -name "*-plain.jar" -exec cp {} /tmp/core-banking.jar \;

FROM eclipse-temurin:21-jre
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /tmp/core-banking.jar app.jar

EXPOSE 8080
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
