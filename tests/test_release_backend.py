"""Release checks with synthetic data; SMTP and database calls are mocked."""
import logging
import os
import smtplib
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from html.parser import HTMLParser
from urllib.parse import urlsplit

from fastapi.testclient import TestClient
import main


class AssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        key = 'src' if tag in ('script', 'img') else 'href' if tag in ('link', 'use') else None
        value = values.get(key, '')
        if value.startswith('/static/'):
            self.assets.append(value)


class ReleaseBackend(unittest.TestCase):
    def setUp(self):
        main._rate_store.clear()
        main._stats_cache.clear()
        self.client = TestClient(main.app)
        self.previous_logging = logging.root.manager.disable
        logging.disable(logging.CRITICAL)

    def tearDown(self):
        self.client.close()
        main._rate_store.clear()
        main._stats_cache.clear()
        logging.disable(self.previous_logging)

    def test_public_pages_and_their_assets_resolve(self):
        paths = ['/', '/profile', '/regions', '/document-draft', '/tools', '/hash',
                 '/dashboard', '/cases', '/billing', '/judgments', '/verify',
                 '/bail-bond', '/vakalatnama', '/memo-appearance', '/legal-notice',
                 '/legal-notice-custom', '/pricing', '/contact', '/privacy-policy']
        for path in paths:
            with self.subTest(path=path):
                main._rate_store.clear()
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn('text/html', response.headers['content-type'])
                self.assertNotIn('<!-- site-header -->', response.text)
                self.assertNotIn('{{nav_', response.text)
                self.assertEqual(response.headers['x-content-type-options'], 'nosniff')
                self.assertEqual(response.headers['x-frame-options'], 'DENY')
                parser = AssetParser()
                parser.feed(response.text)
                for asset in parser.assets:
                    asset_response = self.client.get(asset)
                    self.assertEqual(asset_response.status_code, 200, asset)
                    fragment = urlsplit(asset).fragment
                    if fragment and '/site-icons.svg' in asset:
                        self.assertIn('id="'+fragment+'"', asset_response.text, asset)
                        if fragment == 'globe':
                            self.assertIn('?v=', asset, 'New icons need a fresh URL for existing caches')

    def test_asset_loading_does_not_exhaust_dynamic_request_allowance(self):
        for _ in range(main.RATE_LIMIT + 5):
            self.assertEqual(self.client.get('/static/global.js?v=release-test').status_code, 200)
        self.assertEqual(self.client.get('/regions').status_code, 200)

    def test_dynamic_api_rate_limit_still_enforced(self):
        for _ in range(main.RATE_LIMIT):
            self.assertEqual(self.client.get('/health').status_code, 200)
        self.assertEqual(self.client.get('/health').status_code, 429)

    def test_feedback_validation_rejects_invalid_input_without_sending(self):
        base = dict(type='General', page='Tools', message='Example release fixture')
        with patch('main.smtplib.SMTP_SSL') as smtp:
            for overrides in ({'message':' '}, {'message':'x'*1001}, {'email':'invalid-address'}):
                self.assertEqual(self.client.post('/feedback',json={**base,**overrides}).status_code,422)
            smtp.assert_not_called()
        self.assertIn('maxlength="1000"', self.client.get('/tools').text)

    def test_feedback_acceptance_and_failure_are_truthful(self):
        fixture = dict(type='General',page='Tools',message='Synthetic release fixture',email='reply@example.invalid')
        env = {'GMAIL_USER':'sender@example.invalid','GMAIL_PASS':'synthetic-test-only','FEEDBACK_TO':'owner@example.invalid'}
        with patch.dict(os.environ, env), patch('main.smtplib.SMTP_SSL') as smtp:
            response = self.client.post('/feedback',json=fixture)
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json(),{'ok':True})
            smtp.return_value.__enter__.return_value.send_message.assert_called_once()
        with patch.dict(os.environ, env), patch('main.smtplib.SMTP_SSL',side_effect=smtplib.SMTPAuthenticationError(535,b'Synthetic rejection')):
            response = self.client.post('/feedback',json=fixture)
            self.assertEqual(response.status_code,503)
            self.assertFalse(response.json()['ok'])
            self.assertNotIn('synthetic-test-only',response.text)

    def test_judgment_query_uses_parameters_and_bounded_pagination(self):
        conn = MagicMock()
        conn.fetchval = AsyncMock(return_value=1)
        conn.fetch = AsyncMock(return_value=[{'id':1,'title':'Example judgment','court':'Supreme Court','judgment_date':'2026-12-06','source_url':'https://example.invalid/','headnote':'Synthetic','practice_area':'general','source_name':'Example'}])
        pool = MagicMock()
        pool.acquire = AsyncMock(return_value=conn)
        pool.release = AsyncMock()
        query = "Example' OR 1=1 --"
        with patch('main.get_judgment_pool',new=AsyncMock(return_value=pool)):
            response = self.client.get('/api/judgments',params={'q':query,'limit':999,'page':-2})
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()['limit'],50)
        self.assertEqual(response.json()['page'],0)
        sql,*params = conn.fetch.call_args.args
        self.assertNotIn(query,sql)
        self.assertIn('%'+query+'%',params)
        pool.release.assert_awaited_once_with(conn)

    def test_qa_read_closes_connection_and_admin_remains_protected(self):
        conn = MagicMock()
        conn.fetch = AsyncMock(return_value=[])
        conn.close = AsyncMock()
        with patch('main.get_qa_connection',new=AsyncMock(return_value=conn)):
            self.assertEqual(self.client.get('/api/qa/questions').json(),[])
        conn.close.assert_awaited_once()
        self.assertEqual(self.client.get('/api/admin/qa/questions').status_code,403)


if __name__ == '__main__':
    unittest.main()
