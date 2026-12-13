(function (Scratch) {
    'use strict';

    class GeoIpExtension {
        getInfo() {
            return {
                id: "Internet",
                name: "网络",
                color1: "#20a0ff",
                color2: "#0012dd",
                blocks: [
                    {
                        opcode: 'this_computer_ip',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "本机网络JSON信息"
                    },
                    {
                        opcode: 'get_ip',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "公网IPv4地址"
                    },
                    {
                        opcode: 'get_country',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "国家名称"
                    },
                    {
                        opcode: 'get_countrycode',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "国家代码"
                    },
                    {
                        opcode: 'get_region',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "省份名称"
                    },
                    {
                        opcode: 'get_regioncode',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "省份代码"
                    },
                    {
                        opcode: 'get_city',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "城市名称"
                    },
                    {
                        opcode: 'get_isp',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "运营商名称"
                    },
                    {
                        opcode: 'get_organization',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "网络组织"
                    },
                    {
                        opcode: 'get_asn',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "ASN编号"
                    },
                    {
                        opcode: 'get_asnorg',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "ASN组织名称"
                    },
                    {
                        opcode: 'get_latitude',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "纬度"
                    },
                    {
                        opcode: 'get_longitude',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "经度"
                    },
                    {
                        opcode: 'get_timezone',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "时区"
                    },
                    {
                        opcode: 'get_continent',
                        blockType: Scratch.BlockType.REPORTER,
                        text: "大洲代码"
                    }
                ]
            };
        }

        this_computer_ip() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.text();
            })
            .catch(function(err) {
                return "网络请求失败：" + err;
            });
        }

        get_ip() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.ip;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_country() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.country;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_countrycode() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.country_code;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_region() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.region;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_regioncode() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.region_code;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_city() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.city;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_isp() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.isp;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_organization() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.organization;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_asn() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.asn;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_asnorg() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.asn_organization;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_latitude() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.latitude;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_longitude() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.longitude;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_timezone() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.timezone;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }

        get_continent() {
            return fetch('https://api.ip.sb/geoip', {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome"
                }
            })
            .then(function(resp) {
                return resp.json();
            })
            .then(function(data) {
                return data.continent_code;
            })
            .catch(function(err) {
                return "请求失败：" + err;
            });
        }
    }

    Scratch.extensions.register(new GeoIpExtension());
})(Scratch);