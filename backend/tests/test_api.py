import unittest
import urllib.request
import json

BASE_URL = "http://127.0.0.1:8083"


class TestDebugLabAPI(unittest.TestCase):

    def test_stats(self):
        response = urllib.request.urlopen(
            BASE_URL + "/api/stats"
        )

        data = json.loads(response.read())

        self.assertEqual(response.status, 200)
        self.assertEqual(data["total_stations"], 3000)

    def test_pagination(self):
        response = urllib.request.urlopen(
            BASE_URL + "/api/stations?page=1&page_size=25"
        )

        data = json.loads(response.read())

        self.assertEqual(response.status, 200)
        self.assertEqual(len(data["items"]), 25)


if __name__ == "__main__":
    unittest.main()