FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -B -q dependency:go-offline
COPY src src
# Tests need Docker, so they run in CI and locally, not inside this image build
RUN ./mvnw -B -q package -DskipTests

FROM eclipse-temurin:21-jre-alpine
# Security fixes that are newer than the base image
RUN apk upgrade --no-cache && adduser -S payflow
WORKDIR /app
COPY --from=build /app/target/payflow.jar app.jar
USER payflow
EXPOSE 8080
# Leaves room in the memory limit for threads and everything else outside the Java heap
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-jar", "app.jar"]
