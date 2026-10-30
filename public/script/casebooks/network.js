// Draws an identified entity's social network once its panel scrolls into view.
// The page supplies the entity id and the URL of its relations JSON on #network.
$(document).ready(function() {
  var panel = document.getElementById('social_network');
  var container = document.getElementById('network');
  if (!panel || !container) return;

  var entityId = container.getAttribute('data-entity');
  var largeNetworkThreshold = 1000;
  var nodes, edges, isLarge, network;

  function nodeTitle(node) {
    var title = document.createElement('div');
    [node.label + ' (' + node.id + ')', 'Sex: ' + (node.sex || 'U'), 'DoB: ' + (node.dob || 'Not recorded')].forEach(function(line, i) {
      if (i) title.appendChild(document.createElement('br'));
      title.appendChild(document.createTextNode(line));
    });
    return title;
  }

  function visibleNodes() {
    var types = $('#relation_type input:checked').map(function() { return this.value; }).get();
    var level = Number($('#level_selector').val());
    return nodes.get({
      filter: function(item) {
        return item.id === entityId || (item.level <= level && item.type.some(function(t) { return types.indexOf(t) !== -1; }));
      }
    });
  }

  function draw() {
    if (network) network.destroy();
    var options = {
      height: '1000px',
      clickToUse: true,
      groups: {
        M: { color: { border: '#AA4643', background: '#AA4643', highlight: { border: 'black', background: '#AA4643' } } },
        F: { color: { border: '#4572A7', background: '#4572A7', highlight: { border: 'black', background: '#4572A7' } } },
        U: { color: { border: '#808080', background: '#808080', highlight: { border: 'black', background: '#808080' } } }
      },
      nodes: { shape: 'dot', scaling: { min: 5, max: 10 } },
      edges: { color: '#9eb8d7', scaling: { min: 1, max: 2 } },
      physics: isLarge ? { stabilization: false } : { enabled: true, stabilization: false },
      interaction: { navigationButtons: true, keyboard: false, tooltipDelay: 200, hideEdgesOnDrag: true, hover: true }
    };
    if (isLarge) options.layout = { improvedLayout: false };
    network = new vis.Network(container, { nodes: visibleNodes(), edges: edges }, options);
    network.focus(entityId);
    network.selectNodes([entityId]);
    network.fit();
    $('#network_filter').show();
    network.moveNode(entityId, 0, 0);
    network.on('doubleClick', function(params) {
      if (Array.isArray(params.nodes) && params.nodes.length) {
        window.location = '/identified-entities/' + params.nodes[0];
      }
    });
  }

  function load() {
    fetch(container.getAttribute('data-relations'))
      .then(function(response) { return response.json(); })
      .then(function(data) {
        nodes = new vis.DataSet(data.nodes.map(function(n) {
          var node = { id: n.id, label: n.label, value: n.value, level: n.level, type: n.type, title: nodeTitle(n), group: n.sex || 'U' };
          if (n.id === entityId) {
            node.shape = 'star';
            node.x = 0;
            node.y = 0;
            node.fixed = { x: true, y: true };
          }
          return node;
        }));
        edges = new vis.DataSet(data.edges);
        isLarge = data.edges.length >= largeNetworkThreshold;
        $('#applyFilter').click(draw);
        if (isLarge) {
          $('#social_network .network_large').show().find('button').click(function() {
            $('#social_network .network_large').fadeOut('slow', function() {
              $('#social_network .network_message').fadeIn('slow', draw);
            });
          });
        } else {
          $('#social_network .network_message').show();
          draw();
        }
      });
  }

  var observer = new IntersectionObserver(function(entries) {
    if (entries.some(function(entry) { return entry.isIntersecting; })) {
      observer.disconnect();
      load();
    }
  }, { rootMargin: '200px' });
  observer.observe(panel);
});
