FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends gcc g++ gdb python3 openjdk-17-jdk-headless && rm -rf /var/lib/apt/lists/*
COPY . /opt/tracer/
RUN javac -d /opt/tracer /opt/tracer/TraceJava.java
ENTRYPOINT ["python3", "/opt/tracer/runner.py"]
