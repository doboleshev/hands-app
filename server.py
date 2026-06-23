#!/usr/bin/env python3
"""Локальный сервер «Руки» — статика + REST API для заказов и оценок."""
import json
import os
import threading
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import parse_qs, urlparse

PORT = 8080
STORE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "store.json")
ADMIN_KEY = "hands2026"
_lock = threading.Lock()

DEFAULT_STORE = {
    "orders": [
        {
            "id": 1718000000001,
            "city": "Москва",
            "cityId": "moscow",
            "items": [{"title": "Установить люстру", "price": 2100, "qty": 1}],
            "total": 2100,
            "address": "ул. Тверская, 12, кв. 45",
            "fullAddress": "Москва, ул. Тверская, 12, кв. 45",
            "name": "Алексей",
            "phone": "+7 900 111-22-33",
            "date": "2026-06-10",
            "time": "15:00 – 18:00",
            "comment": "",
            "status": "done",
            "master": "Иван Петров",
            "created": "08.06.2026",
            "completedAt": "10.06.2026",
            "rating": None
        },
        {
            "id": 1718000000002,
            "city": "Казань",
            "cityId": "kazan",
            "items": [{"title": "Установить смеситель", "price": 1760, "qty": 1}],
            "total": 1760,
            "address": "ул. Баумана, 5",
            "fullAddress": "Казань, ул. Баумана, 5",
            "name": "Мария",
            "phone": "+7 900 444-55-66",
            "date": "2026-06-05",
            "time": "12:00 – 15:00",
            "comment": "",
            "status": "done",
            "master": "Анатолий Ч.",
            "created": "03.06.2026",
            "completedAt": "05.06.2026",
            "rating": {
                "stars": 5,
                "text": "Быстро и аккуратно, рекомендую!",
                "createdAt": "05.06.2026"
            }
        }
    ],
    "reviews": []
}


def load_store():
    if os.path.exists(STORE_FILE):
        with open(STORE_FILE, encoding="utf-8") as f:
            return json.load(f)
    data = json.loads(json.dumps(DEFAULT_STORE))
    save_store(data)
    return data


def save_store(data):
    with open(STORE_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def find_order(store, order_id):
    for order in store["orders"]:
        if order["id"] == order_id:
            return order
    return None


class HandsHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if args and str(args[0]).startswith("GET /api"):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Admin-Key")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if not length:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def is_admin(self):
        return self.headers.get("X-Admin-Key") == ADMIN_KEY

    def api_path(self):
        return urlparse(self.path).path

    def do_GET(self):
        path = self.api_path()
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)

        if path == "/api/orders":
            with _lock:
                store = load_store()
            orders = sorted(store["orders"], key=lambda o: o["id"], reverse=True)
            if not self.is_admin():
                phone = qs.get("phone", [""])[0].strip()
                if not phone:
                    self.send_json(200, [])
                    return
                orders = [o for o in orders if o.get("phone") == phone]
            self.send_json(200, orders)
            return

        if path == "/api/reviews":
            with _lock:
                store = load_store()
            reviews = store.get("reviews", [])
            rated = [
                {
                    "date": o["rating"]["createdAt"],
                    "city": o["city"],
                    "place": o.get("address", ""),
                    "price": o["total"],
                    "service": ", ".join(i["title"] for i in o["items"]),
                    "author": o["name"],
                    "orders": 1,
                    "text": o["rating"]["text"],
                    "master": o.get("master", "Мастер"),
                    "rating": o["rating"]["stars"],
                    "orderId": o["id"]
                }
                for o in store["orders"]
                if o.get("rating")
            ]
            self.send_json(200, reviews + rated)
            return

        if path == "/api/stats":
            if not self.is_admin():
                self.send_json(403, {"error": "Требуется ключ администратора"})
                return
            with _lock:
                store = load_store()
            orders = store["orders"]
            rated = [o["rating"]["stars"] for o in orders if o.get("rating")]
            self.send_json(200, {
                "total": len(orders),
                "pending": sum(1 for o in orders if o["status"] == "pending"),
                "confirmed": sum(1 for o in orders if o["status"] == "confirmed"),
                "done": sum(1 for o in orders if o["status"] == "done"),
                "rated": len(rated),
                "avgRating": round(sum(rated) / len(rated), 1) if rated else 0
            })
            return

        return SimpleHTTPRequestHandler.do_GET(self)

    def do_POST(self):
        path = self.api_path()

        if path == "/api/orders":
            body = self.read_json()
            with _lock:
                store = load_store()
                store["orders"].insert(0, body)
                save_store(store)
            self.send_json(201, body)
            return

        if path.startswith("/api/orders/") and path.endswith("/rating"):
            order_id = int(path.split("/")[3])
            body = self.read_json()
            stars = body.get("stars")
            text = (body.get("text") or "").strip()
            if not stars or stars < 1 or stars > 5:
                self.send_json(400, {"error": "Оценка от 1 до 5"})
                return
            if not text:
                self.send_json(400, {"error": "Напишите отзыв"})
                return

            from datetime import datetime
            now = datetime.now().strftime("%d.%m.%Y")

            with _lock:
                store = load_store()
                order = find_order(store, order_id)
                if not order:
                    self.send_json(404, {"error": "Заказ не найден"})
                    return
                if order["status"] != "done":
                    self.send_json(400, {"error": "Оценить можно только выполненный заказ"})
                    return
                if order.get("rating"):
                    self.send_json(400, {"error": "Заказ уже оценён"})
                    return
                order["rating"] = {"stars": stars, "text": text, "createdAt": now}
                save_store(store)
            self.send_json(200, order)
            return

        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        if not self.is_admin():
            self.send_json(403, {"error": "Требуется ключ администратора"})
            return

        path = self.api_path()
        parts = path.strip("/").split("/")
        if len(parts) != 3 or parts[0] != "api" or parts[1] != "orders":
            self.send_json(404, {"error": "Not found"})
            return

        order_id = int(parts[2])
        body = self.read_json()

        with _lock:
            store = load_store()
            order = find_order(store, order_id)
            if not order:
                self.send_json(404, {"error": "Заказ не найден"})
                return

            if "status" in body:
                status = body["status"]
                if status not in ("pending", "confirmed", "done"):
                    self.send_json(400, {"error": "Неверный статус"})
                    return
                order["status"] = status
                if status == "done" and not order.get("completedAt"):
                    from datetime import datetime
                    order["completedAt"] = datetime.now().strftime("%d.%m.%Y")

            if "master" in body:
                order["master"] = body["master"].strip()

            save_store(store)
        self.send_json(200, order)


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    load_store()
    server = HTTPServer(("", PORT), HandsHandler)
    print(f"\n  Руки — сервер запущен")
    print(f"  Приложение:  http://localhost:{PORT}")
    print(f"  Админка:     http://localhost:{PORT}/admin.html")
    print(f"  Ключ админа: {ADMIN_KEY}")
    print(f"  Остановка:   Ctrl+C\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен.")


if __name__ == "__main__":
    main()
