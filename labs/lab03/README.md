# 实验 03　全连接网络与卷积网络分类

[训练代码](code/lab3.py) · [实验结果](results)

在本实验目录中打开终端，按需安装 CPU 版 PyTorch、NumPy、Matplotlib 和 scikit-learn。
MNIST 和 CIFAR-10 另需与 PyTorch 兼容的 torchvision。下列命令会在首次运行时下载所选图像数据集。

各命令采用归档配置的训练参数，新结果写入 `rerun/`。原始配置、逐轮记录、测试指标和图表保存在对应的结果目录。

### [l3_cifar](results/l3_cifar)

```console
python code/lab3.py --epochs 5 --lr 0.001 --batch-size 32 --seed 42 --dataset cifar10 --hidden 16 --data-root ./data --train-limit 5000 --download --out rerun/l3_cifar
```

### [l3_iris16](results/l3_iris16)

```console
python code/lab3.py --epochs 100 --lr 0.001 --batch-size 32 --seed 42 --dataset iris --hidden 16 --data-root ./data --train-limit 5000 --out rerun/l3_iris16
```

### [l3_iris32](results/l3_iris32)

```console
python code/lab3.py --epochs 100 --lr 0.001 --batch-size 32 --seed 42 --dataset iris --hidden 32 --data-root ./data --train-limit 5000 --out rerun/l3_iris32
```

### [l3_mnist](results/l3_mnist)

```console
python code/lab3.py --epochs 5 --lr 0.001 --batch-size 32 --seed 42 --dataset mnist --hidden 16 --data-root ./data --train-limit 5000 --download --out rerun/l3_mnist
```
