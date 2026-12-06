using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal sealed class CampusServer : IDisposable
{
    private readonly Dictionary<string, byte[]> assets = new Dictionary<string, byte[]>(StringComparer.Ordinal);
    private readonly TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
    private volatile bool running = true;
    public string Address { get; private set; }

    public CampusServer()
    {
        using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("Campus.zip"))
        using (var archive = new ZipArchive(resource, ZipArchiveMode.Read))
            foreach (ZipArchiveEntry entry in archive.Entries)
                if (entry.Name.Length > 0)
                    using (Stream file = entry.Open())
                    using (var data = new MemoryStream())
                    {
                        file.CopyTo(data);
                        assets.Add("/" + entry.FullName.Replace('\\', '/'), data.ToArray());
                    }
        if (!assets.ContainsKey("/index.html")) throw new InvalidDataException("体验包缺少入口页面。");
        listener.Start();
        Address = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port + "/";
        var worker = new Thread(Accept) { IsBackground = true };
        worker.Start();
    }
    private void Accept()
    {
        while (running)
        {
            try
            {
                var client = listener.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(delegate { Serve(client); });
            }
            catch (SocketException) { if (running) Thread.Sleep(25); }
            catch (ObjectDisposedException) { break; }
        }
    }
    private static string MediaType(string path)
    {
        switch (Path.GetExtension(path))
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "text/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".webp": return "image/webp";
            case ".jpg": return "image/jpeg";
            case ".png": return "image/png";
            case ".glb": return "model/gltf-binary";
            case ".json": return "application/json";
            case ".txt": return "text/plain; charset=utf-8";
            default: return "application/octet-stream";
        }
    }
    private void Serve(TcpClient client)
    {
        using (client)
        try
        {
            client.ReceiveTimeout = 4000;
            client.SendTimeout = 10000;
            using (NetworkStream stream = client.GetStream())
            {
                var header = new List<byte>(512);
                while (header.Count < 8192)
                {
                    int value = stream.ReadByte();
                    if (value < 0) return;
                    header.Add((byte)value);
                    int n = header.Count;
                    if (n >= 4 && header[n-4] == 13 && header[n-3] == 10 && header[n-2] == 13 && value == 10) break;
                }
                if (header.Count >= 8192) return;
                string line = Encoding.ASCII.GetString(header.ToArray()).Split('\n')[0].TrimEnd('\r');
                string[] parts = line.Split(' ');
                if (parts.Length != 3 || (parts[0] != "GET" && parts[0] != "HEAD")) return;
                string path = parts[1].Split('?')[0];
                if (path == "/") path = "/index.html";
                byte[] body;
                bool found = assets.TryGetValue(path, out body);
                if (!found) body = new byte[0];
                string response = "HTTP/1.1 " + (found ? "200 OK" : "404 Not Found") + "\r\nContent-Type: " + (found ? MediaType(path) : "text/plain")
                    + "\r\nContent-Length: " + body.Length + "\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n\r\n";
                byte[] bytes = Encoding.ASCII.GetBytes(response);
                stream.Write(bytes, 0, bytes.Length);
                if (parts[0] == "GET") stream.Write(body, 0, body.Length);
            }
        }
        catch (IOException) { /* Closing a tab may interrupt a response. */ }
        catch (SocketException) { /* Client disconnected. */ }
    }
    public void Dispose() { running = false; listener.Stop(); }
}

internal static class CampusPlayer
{
    private static void Open(string url)
    {
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool check = args.Length == 2 && args[0] == "--verify-port";
        try
        {
            using (var server = new CampusServer())
            {
                if (check)
                {
                    // Automation supplies a unique temporary directory. Its removal ends the test server.
                    string marker = Path.GetFullPath(args[1]);
                    File.WriteAllText(marker, server.Address, new UTF8Encoding(false));
                    for (int i=0; i<3600 && File.Exists(marker); i++) Thread.Sleep(200);
                    return 0;
                }
                Application.EnableVisualStyles();
                using (var form = new Form { Text = "雨线 · 卓越楼", ClientSize = new Size(410,152),
                    FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, StartPosition = FormStartPosition.CenterScreen })
                {
                    var label = new Label { Text = "雨线已在本机运行。游玩期间请保持此窗口打开。", Left = 19, Top = 20, AutoSize = true };
                    var link = new LinkLabel {Text = server.Address, Left = 19, Top = 54, AutoSize = true};
                    link.LinkClicked += delegate { Open(server.Address); };
                    var open = new Button { Text = "打开游戏", Left = 18, Top = 96, Width = 114, Height = 32 };
                    var exit = new Button { Text = "结束体验", Left = 146, Top = 96, Width = 114, Height = 32 };
                    open.Click += delegate { Open(server.Address); };
                    exit.Click += delegate { form.Close(); };
                    form.Controls.AddRange(new Control[] {label, link, open, exit});
                    form.Shown += delegate { try { Open(server.Address); } catch { label.Text = "请在 Edge 或 Chrome 中打开下列本机地址。"; } };
                    Application.Run(form);
                }
            }
            return 0;
        }
        catch (Exception error)
        {
            if (!check) MessageBox.Show(error.Message, "雨线启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
