# 实验 04　RNN 与 LSTM 字符级文本生成

[训练代码](code/lab4.py) · [实验结果](results)

在本实验目录中打开终端，按需安装 CPU 版 PyTorch、NumPy、Matplotlib 和 scikit-learn。

各命令采用归档配置的训练参数，新结果写入 `rerun/`。原始配置、逐轮记录、测试指标和图表保存在对应的结果目录。

### [l4_lstm24](results/l4_lstm24)

```console
python code/lab4.py --epochs 10 --lr 0.003 --batch-size 32 --seed 42 --model lstm --hidden 64 --layers 1 --seq-len 24 --temperature 0.8 --prompt 今天 --corpus code/corpus.txt --out rerun/l4_lstm24
```

### [l4_lstm48](results/l4_lstm48)

```console
python code/lab4.py --epochs 10 --lr 0.003 --batch-size 32 --seed 42 --model lstm --hidden 64 --layers 1 --seq-len 48 --temperature 0.8 --prompt 今天 --corpus code/corpus.txt --out rerun/l4_lstm48
```

### [l4_rnn24](results/l4_rnn24)

```console
python code/lab4.py --epochs 10 --lr 0.003 --batch-size 32 --seed 42 --model rnn --hidden 64 --layers 1 --seq-len 24 --temperature 0.8 --prompt 今天 --corpus code/corpus.txt --out rerun/l4_rnn24
```
