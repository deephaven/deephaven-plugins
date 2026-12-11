from deephaven_server.server import Server

# Creating a Server instance initializes the JVM, which is required before importing from deephaven
if Server.instance is None:
    Server(port=10000, jvm_args=["-Xmx4g"])
