# -*- coding: utf-8 -*-
"""
课堂派 PDF 课件下载器 (多线程版)
使用说明:
1. 安装依赖: pip install requests pillow
2. 运行本脚本: python download_ketangpai.py
3. 打开课堂派课件预览页面，按 F12 打开开发者工具
4. 切换到 Network (网络) 标签，过滤关键词 GetPage (或 getpage)
5. 右键复制该请求的完整 URL，粘贴到本脚本中运行即可。
"""

import os
import re
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image

# 禁用 requests 警告
requests.packages.urllib3.disable_warnings()

def get_page_data(base_url, params, page_idx):
    # sn 参数是 0 开始的页码 (page_idx - 1)
    page_params = params.copy()
    page_params['sn'] = page_idx - 1
    
    url = f"{base_url}?{urllib.parse.urlencode(page_params)}"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
    
    try:
        response = requests.get(url, headers=headers, verify=False, timeout=15)
        if response.status_code == 200:
            return response.json()
    except Exception as e:
        print(f"\n[Error] 获取第 {page_idx} 页数据失败: {e}")
    return None

def download_image(img_key, page_idx, temp_dir):
    img_url = f"https://document.ketangpai.com/img?img={img_key}"
    try:
        response = requests.get(img_url, verify=False, timeout=20)
        if response.status_code == 200:
            img_path = os.path.join(temp_dir, f"{page_idx:04d}.png")
            with open(img_path, 'wb') as f:
                f.write(response.content)
            return img_path
    except Exception as e:
        print(f"\n[Error] 下载第 {page_idx} 页图片失败: {e}")
    return None

def main():
    print("="*60)
    print("         课堂派 PDF 课件下载器 (多线程优化版)")
    print("="*60)
    
    url_input = input("请输入 GetPage 的请求 URL (在开发者工具 Network 过滤 GetPage 获取):\n").strip()
    if not url_input:
        print("URL 不能为空！")
        return
        
    try:
        parsed = urllib.parse.urlparse(url_input)
        base_url = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
        params = urllib.parse.parse_qs(parsed.query)
        params = {k: v[0] for k, v in params.items()}
    except Exception as e:
        print(f"解析 URL 失败，请确保复制了完整的 GetPage 请求链接。错误: {e}")
        return
    
    print("\n正在连接并获取文档基本信息...")
    first_page = get_page_data(base_url, params, 1)
    if not first_page:
        print("无法获取文档数据，请检查 URL 是否有效（或网络是否正常）。")
        return
        
    page_count = first_page.get("PageCount")
    if not page_count:
        # 尝试从返回的接口其他字段解析
        print("未能自动获取总页数，请手动输入总页数 (直接回车默认尝试 100 页):")
        page_count_input = input().strip()
        page_count = int(page_count_input) if page_count_input.isdigit() else 100
    else:
        print(f"解析成功！文档总计 {page_count} 页。")
    
    # 创建临时文件夹
    temp_dir = "temp_images"
    if not os.path.exists(temp_dir):
        os.makedirs(temp_dir)
        
    print("\n[第 1 步] 正在多线程拉取所有页面图片 Key...")
    image_keys = [None] * page_count
    
    def fetch_key(idx):
        data = get_page_data(base_url, params, idx)
        if data:
            next_page = data.get("NextPage")
            page_index = data.get("PageIndex", idx)
            # 保证页面按顺序放入
            image_keys[page_index - 1] = next_page
            completed = sum(1 for k in image_keys if k is not None)
            print(f"\r进度: 获取 Key {completed}/{page_count}", end="", flush=True)

    # 10线程获取 key
    with ThreadPoolExecutor(max_workers=10) as executor:
        executor.map(fetch_key, range(1, page_count + 1))
        
    print("\n图片 Key 获取完成！")
    
    # 补漏：重试失败的页数
    missing = [i + 1 for i, k in enumerate(image_keys) if k is None]
    if missing:
        print(f"正在重试获取缺失页面的 Key: {missing}...")
        for m in missing:
            data = get_page_data(base_url, params, m)
            if data:
                image_keys[m - 1] = data.get("NextPage")
    
    # 下载图片
    print("\n[第 2 步] 开始并发下载高清页面图片...")
    downloaded_paths = [None] * page_count
    
    def dl_task(args):
        idx, key = args
        if not key:
            return
        path = download_image(key, idx, temp_dir)
        downloaded_paths[idx - 1] = path
        completed = sum(1 for p in downloaded_paths if p is not None)
        print(f"\r进度: 下载图片 {completed}/{page_count}", end="", flush=True)

    with ThreadPoolExecutor(max_workers=8) as executor:
        executor.map(dl_task, enumerate(image_keys, 1))
        
    print("\n图片下载完成！")
    
    # 合并为 PDF
    print("\n[第 3 步] 正在将所有图片转换为 PDF...")
    pdf_pages = []
    for idx in range(1, page_count + 1):
        img_path = os.path.join(temp_dir, f"{idx:04d}.png")
        if os.path.exists(img_path):
            try:
                img = Image.open(img_path).convert('RGB')
                pdf_pages.append(img)
            except Exception as e:
                print(f"\n打开第 {idx} 页图片失败: {e}")
                
    if not pdf_pages:
        print("错误：未找到任何下载成功的图片！")
        return
        
    output_pdf = input("\n请输入要保存的 PDF 文件名 (例如 '思想道德与法治题库.pdf'):\n").strip()
    if not output_pdf:
        output_pdf = "课堂派课件.pdf"
    if not output_pdf.endswith(".pdf"):
        output_pdf += ".pdf"
        
    try:
        pdf_pages[0].save(output_pdf, save_all=True, append_images=pdf_pages[1:])
        print(f"\n🎉 转换成功！PDF 已保存至: {os.path.abspath(output_pdf)}")
        
        # 清理临时文件
        print("正在清理临时文件...")
        for idx in range(1, page_count + 1):
            img_path = os.path.join(temp_dir, f"{idx:04d}.png")
            if os.path.exists(img_path):
                os.remove(img_path)
        os.rmdir(temp_dir)
        print("清理完毕。")
    except Exception as e:
        print(f"\n生成 PDF 失败: {e}")
        
    input("\n按回车键退出程序...")

if __name__ == '__main__':
    main()
