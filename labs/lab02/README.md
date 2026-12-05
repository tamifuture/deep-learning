# 实验 02　多元线性回归与逻辑回归

[训练代码](code/lab2.py) · [实验结果](results)

在本实验目录中打开终端，按需安装 CPU 版 PyTorch、NumPy、Matplotlib 和 scikit-learn。

各命令采用归档配置的训练参数，新结果写入 `rerun/`。原始配置、逐轮记录、测试指标和图表保存在对应的结果目录。

### [l2_bin_base](results/l2_bin_base)

```console
python code/lab2.py --epochs 30 --lr 0.01 --batch-size 32 --seed 42 --task binary --out rerun/l2_bin_base
```

### [l2_bin_batch](results/l2_bin_batch)

```console
python code/lab2.py --epochs 30 --lr 0.01 --batch-size 128 --seed 42 --task binary --out rerun/l2_bin_batch
```

### [l2_bin_lr](results/l2_bin_lr)

```console
python code/lab2.py --epochs 30 --lr 0.1 --batch-size 32 --seed 42 --task binary --out rerun/l2_bin_lr
```

### [l2_reg_base](results/l2_reg_base)

```console
python code/lab2.py --epochs 30 --lr 0.01 --batch-size 32 --seed 42 --task regression --out rerun/l2_reg_base
```

### [l2_reg_batch](results/l2_reg_batch)

```console
python code/lab2.py --epochs 30 --lr 0.01 --batch-size 128 --seed 42 --task regression --out rerun/l2_reg_batch
```

### [l2_reg_lr](results/l2_reg_lr)

```console
python code/lab2.py --epochs 30 --lr 0.1 --batch-size 32 --seed 42 --task regression --out rerun/l2_reg_lr
```
