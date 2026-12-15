FROM python:3.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics,video VTK_DEFAULT_OPENGL_WINDOW=vtkEGLRenderWindow
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libegl1 libgl1 libglx0 libopengl0 libgomp1 fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY gpu-pilot/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY gpu-pilot/toilet.py gpu-pilot/handler.py ./
RUN python -m py_compile toilet.py handler.py
CMD ["python","-u","handler.py"]
