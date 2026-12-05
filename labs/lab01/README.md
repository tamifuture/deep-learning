# 实验 01　PyTorch 基础与梯度下降

[训练代码](code/lab1.py) · [实验结果](results)

在本实验目录中打开终端，按需安装 CPU 版 PyTorch、NumPy、Matplotlib 和 scikit-learn。

各命令采用归档配置的训练参数，新结果写入 `rerun/`。原始配置、逐轮记录、测试指标和图表保存在对应的结果目录。

### [l1_lr001](results/l1_lr001)

```console
python code/lab1.py --epochs 100 --lr 0.01 --batch-size 32 --seed 42 --out rerun/l1_lr001
```

### [l1_lr01](results/l1_lr01)

```console
python code/lab1.py --epochs 100 --lr 0.1 --batch-size 32 --seed 42 --out rerun/l1_lr01
```

### [l1_lr05](results/l1_lr05)

```console
python code/lab1.py --epochs 100 --lr 0.5 --batch-size 32 --seed 42 --out rerun/l1_lr05
```
