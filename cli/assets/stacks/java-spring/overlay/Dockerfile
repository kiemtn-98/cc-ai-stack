FROM eclipse-temurin:__TEMURIN_VERSION__-jdk-alpine AS build
WORKDIR /app/apps/api
# The wrapper downloads Maven once; the dependencies come next so a change in src does not fetch them again.
COPY apps/api/mvnw apps/api/pom.xml ./
COPY apps/api/.mvn .mvn
RUN sh ./mvnw -B -q dependency:go-offline
COPY apps/api/src src
RUN sh ./mvnw -B -q -DskipTests package

FROM eclipse-temurin:__TEMURIN_VERSION__-jre-alpine
RUN adduser -D app
WORKDIR /app
COPY --from=build /app/apps/api/target/app.jar app.jar
USER app
# The memory limit is an option of the commands below: JAVA_TOOL_OPTIONS would print a line that is not JSON.
ENV LOG_FORMAT=json
EXPOSE 3001
# Applies pending migrations, then starts. Suitable for a single instance.
CMD ["sh", "-c", "java -XX:MaxRAMPercentage=60 -jar app.jar --spring.profiles.active=migrate && exec java -XX:MaxRAMPercentage=60 -jar app.jar"]
