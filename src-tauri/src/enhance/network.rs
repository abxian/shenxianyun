use crate::config::IVerge;
use serde_yaml_ng::{Mapping, Value};

const DOMESTIC: &str = "cn qq.com weixin.com wechat.com qpic.cn gtimg.com tencent.com taobao.com tmall.com alicdn.com alipay.com alipayobjects.com jd.com 360buyimg.com meituan.com dianping.com douyin.com douyincdn.com bytedance.com byteimg.com bilibili.com hdslb.com bilivideo.com baidu.com bdstatic.com 163.com 126.com xiaohongshu.com xhscdn.com kuaishou.com weibo.com sinaimg.cn amap.com mi.com miui.com";
fn servers(values: &[&str]) -> Value {
    Value::Sequence(values.iter().map(|s| Value::from(*s)).collect())
}

fn domestic_tail(config: &mut Mapping) {
    let Some(rules) = config.get_mut("rules").and_then(Value::as_sequence_mut) else {
        return;
    };
    let Some(index) = rules.iter().position(|v| {
        v.as_str().is_some_and(|r| {
            r.split_once(',')
                .is_some_and(|(kind, _)| kind.trim().eq_ignore_ascii_case("MATCH"))
        })
    }) else {
        return;
    };
    let Some((_, target)) = rules[index].as_str().and_then(|r| r.split_once(',')) else {
        return;
    };
    if !matches!(target.trim(), "节点选择" | "漏网之鱼" | "代理" | "PROXY") {
        return;
    }
    let tail: Vec<_> = DOMESTIC
        .split_whitespace()
        .map(|s| Value::from(format!("DOMAIN-SUFFIX,{s},DIRECT")))
        .filter(|r| !rules[..index].contains(r))
        .collect();
    rules.splice(index..index, tail);
}

pub fn apply(config: &mut Mapping, verge: &IVerge, tun: bool) -> anyhow::Result<()> {
    let mode = verge.network_dns_mode.as_deref().unwrap_or("smart");
    if mode == "profile" || verge.enable_dns_settings == Some(true) {
        return Ok(());
    }
    let selector = config
        .get("proxy-groups")
        .and_then(Value::as_sequence)
        .is_some_and(|groups| {
            groups
                .iter()
                .any(|g| g.get("name").and_then(Value::as_str) == Some("节点选择"))
        });
    domestic_tail(config);
    let local = servers(&[
        "https://223.5.5.5/dns-query#DIRECT",
        "https://1.12.12.12/dns-query#DIRECT",
    ]);
    let dns = config.entry("dns".into()).or_insert(Value::Mapping(Mapping::new()));
    if dns.is_null() {
        *dns = Value::Mapping(Mapping::new())
    }
    let Some(dns) = dns.as_mapping_mut() else {
        anyhow::bail!("DNS 配置格式错误")
    };
    dns.insert("enable".into(), true.into());
    if verge.network_ipv4_only == Some(true) {
        dns.insert("ipv6".into(), false.into());
    }
    if mode == "compatible" {
        dns.insert("enhanced-mode".into(), "redir-host".into());
    }
    dns.entry("enhanced-mode".into()).or_insert("redir-host".into());
    for key in ["nameserver", "direct-nameserver", "proxy-server-nameserver"] {
        if dns
            .get(key)
            .is_none_or(|v| v.is_null() || v.as_sequence().is_some_and(Vec::is_empty))
        {
            dns.insert(key.into(), local.clone());
            if key == "direct-nameserver" {
                dns.entry("direct-nameserver-follow-policy".into())
                    .or_insert(true.into());
            }
        }
    }
    if mode == "secure" || mode == "custom" {
        let upstream = if mode == "custom" {
            let s = verge.network_doh.as_deref().unwrap_or_default();
            let u = reqwest::Url::parse(s)?;
            if u.scheme() != "https"
                || u.host_str().is_none()
                || u.password().is_some()
                || !u.username().is_empty()
                || u.query().is_some()
                || u.fragment().is_some()
                || u.path() == "/"
            {
                anyhow::bail!("请使用有效的 HTTPS DNS 地址")
            }
            servers(&[s])
        } else if selector {
            servers(&[
                "https://1.1.1.1/dns-query#节点选择",
                "https://8.8.8.8/dns-query#节点选择",
            ])
        } else {
            local.clone()
        };
        dns.insert("nameserver".into(), upstream);
        dns.insert("fallback".into(), Value::Sequence(vec![]));
    }
    let policy = dns
        .entry("nameserver-policy".into())
        .or_insert(Value::Mapping(Mapping::new()));
    if policy.is_null() {
        *policy = Value::Mapping(Mapping::new())
    }
    let Some(policy) = policy.as_mapping_mut() else {
        anyhow::bail!("DNS 分流策略格式错误")
    };
    for host in DOMESTIC.split_whitespace() {
        policy
            .entry(format!("+.{host}").into())
            .or_insert_with(|| local.clone());
    }
    for host in ["lan", "local", "home.arpa"] {
        policy
            .entry(format!("+.{host}").into())
            .or_insert_with(|| servers(&["system://"]));
    }
    if dns
        .get("fake-ip-filter-mode")
        .and_then(Value::as_str)
        .unwrap_or("blacklist")
        == "blacklist"
        && let Some(filter) = dns
            .entry("fake-ip-filter".into())
            .or_insert(Value::Sequence(vec![]))
            .as_sequence_mut()
    {
        for host in DOMESTIC.split_whitespace().chain([
            "lan",
            "local",
            "home.arpa",
            "sxnn.de",
            "jc116.com",
            "sxy.52nm.de",
            "sxy-api.52nm.de",
        ]) {
            let key = Value::from(format!("+.{host}"));
            if !filter.contains(&key) {
                filter.push(key)
            }
        }
    }
    if tun && let Some(opts) = config.get_mut("tun").and_then(Value::as_mapping_mut) {
        match verge.network_capture.as_deref() {
            Some("off") => {
                opts.insert("dns-hijack".into(), Value::Sequence(vec![]));
            }
            Some("on") => {
                opts.insert("dns-hijack".into(), servers(&["any:53", "tcp://any:53"]));
            }
            _ => {
                opts.entry("dns-hijack".into())
                    .or_insert_with(|| servers(&["any:53", "tcp://any:53"]));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn network_does_not_replace_business_policy() -> anyhow::Result<()> {
        let raw = "dns: {nameserver-policy: {'+.qq.com': [119.29.29.29]}, fake-ip-filter: [keep.test]}\nrules: ['DOMAIN-SUFFIX,douyin.com,专线','MATCH,节点选择']\ntun: {enable: true}";
        for mode in ["smart", "secure", "compatible", "custom", "profile"] {
            let mut config: Mapping = serde_yaml_ng::from_str(raw)?;
            let opts = IVerge {
                network_dns_mode: Some(mode.into()),
                network_doh: Some("https://dns.alidns.com/dns-query".into()),
                ..Default::default()
            };
            let before = config.clone();
            apply(&mut config, &opts, true)?;
            if mode == "profile" {
                assert_eq!(config, before);
                continue;
            }
            assert_eq!(config["rules"][0], before["rules"][0]);
            assert_eq!(
                config["dns"]["nameserver-policy"]["+.qq.com"],
                before["dns"]["nameserver-policy"]["+.qq.com"]
            );
            assert_eq!(config["dns"]["fake-ip-filter"][0], "keep.test");
            assert!(
                config["rules"]
                    .as_sequence()
                    .is_some_and(|r| r.contains(&Value::from("DOMAIN-SUFFIX,qq.com,DIRECT")))
            );
            let first = config.clone();
            apply(&mut config, &opts, true)?;
            assert_eq!(first, config);
            if mode == "smart"
                && let Ok(file) = std::env::var("NET634_SAMPLE")
            {
                std::fs::write(file, serde_yaml_ng::to_string(&config)?)?
            }
        }
        Ok(())
    }
}
